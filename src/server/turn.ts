import { objectStorage } from "./object-storage";
import { originalKey, fingerprint, turnFiles } from "./originals";
import { parseScan, interrupted, type Post } from "./reducto";
import { after } from "next/server";
import { RunTrace, publishTrace } from "./trace";
import { createHash } from "node:crypto";
import { z } from "zod";
import { profiles, type AgentProfile } from "../profile";
import { type Emit, type Input, runTurn } from "./agent";
import { verifySources, Problem, prepareFile, problemIn } from "./files";
import {
  reserveScan,
  saveScans,
  admit,
  complete,
  context,
  fail,
  spentUsd,
} from "./store";
import { session, type Viewer } from "./access";
import { liveConfig, spendLimit, type Budget } from "./live";
import { turnCostUsd } from "./paid";
import { referenceDocuments } from "./reference-store";
import {
  referenceCode,
  type ReferenceCode,
} from "../tenders/reference-tenders";
import { priorRequest } from "../tenders/prior-case";

async function parse(
  req: Request,
  { limits, id }: AgentProfile,
  conversationId: string,
) {
  const maxRequestMiB = limits.maxFiles * limits.maxFileMiB + 1;
  const size = Number(req.headers.get("content-length"));
  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > maxRequestMiB * 1024 * 1024
  )
    throw new Problem(413, "Máximo " + maxRequestMiB + " MiB.");
  const data = await req.formData();
  const text = z
    .string()
    .trim()
    .min(1)
    .max(limits.maxMessageChars)
    .parse(data.get("text"));
  const requestId = z.uuid().parse(data.get("requestId"));
  const { uploads, reused } = await turnFiles(
    data,
    conversationId,
    limits.maxFiles,
    req.signal,
  );
  // A buyer's first message may start from a tender already loaded.
  const reference = referenceCode.nullable().parse(data.get("fromTender"));
  if (reference && id !== "kai")
    throw new Problem(
      403,
      "Solo el Comprador parte de una licitación existente.",
    );
  const hash = createHash("sha256").update(JSON.stringify(text));
  if (reference) hash.update(JSON.stringify(["fromTender", reference]));
  const files = await Promise.all(
    uploads.map(async (file) => {
      const safeName = file.name.replace(/[\\/]/g, "_");
      const name =
        safeName.slice(0, -4).slice(0, 176).toWellFormed() + safeName.slice(-4);
      const { pages, scan } = await prepareFile(file, limits, id === "kai");
      const bytes = new Uint8Array(await file.arrayBuffer());
      return {
        name,
        pages,
        bytes,
        reused,
        id: crypto.randomUUID(),
        scan: scan ? file : null,
        fingerprint: fingerprint(bytes),
      };
    }),
  );
  for (const { name, fingerprint } of files)
    hash.update(JSON.stringify([name, fingerprint]));
  return { text, requestId, files, reference, inputHash: hash.digest("hex") };
}
async function config() {
  if (process.env.AGENT_MODE === "demo")
    return { mode: "demo", model: "demo" } as const;
  const live = liveConfig();
  const remainingUsd = live.capUsd - (await spentUsd());
  if (remainingUsd <= 0) throw spendLimit();
  const budget: Budget = { price: live.price, remainingUsd };
  return { mode: "live", model: live.model, cap: live.capUsd, budget } as const;
}
type Config = Awaited<ReturnType<typeof config>>;
type Turn = Extract<
  Awaited<ReturnType<typeof admitRequest>>,
  { duplicate: false }
>;
async function execute(
  req: Request,
  turn: Turn,
  viewer: Viewer,
  emit: Emit,
  trace: RunTrace,
  settings: Config,
) {
  const { message, artifact } = turn;
  const remaining = turn.run.deadline.getTime() - Date.now();
  if (remaining <= 0) throw new Problem(408, "Se agotó el tiempo del turno.");
  const signal = AbortSignal.timeout(remaining);
  emit({ type: "started", messageId: message.id });
  await prepareAttachments(turn, signal, trace);
  const input = await context(message.conversationId);
  signal.throwIfAborted();
  const result = await runTurn(
    {
      ...input,
      runId: turn.run.id,
      conversationId: message.conversationId,
      ownerId: viewer.userId,
      artifact,
      text: message.text,
      recovered: turn.recovered,
    },
    profiles[viewer.agent],
    signal,
    emit,
    settings.mode,
    trace,
    settings.mode === "live" ? settings.budget : undefined,
  );
  signal.throwIfAborted();
  if ((await session(req.headers)).userId !== viewer.userId)
    throw new Problem(401, "La sesión venció.");
  const sources = verifySources(result.refs, input.files);
  const warning =
    sources.length !== result.refs.length
      ? "\nNo se pudo comprobar alguna de las fuentes."
      : "";
  const messageId = await complete(message, {
    ...result,
    ...spent(trace, settings),
    text: result.text + warning,
    sources,
    base: artifact,
  });
  emit({ type: "completed", messageId });
}
function spent(trace: RunTrace, settings: Config) {
  const usage = trace.usage();
  const costUsd =
    settings.mode === "live" ? turnCostUsd(trace, settings.budget) : 0;
  return { usage, costUsd };
}
type Reporting = {
  after: (callback: () => Promise<void>) => void;
  publishTrace: typeof publishTrace;
};
function stream(
  req: Request,
  turn: Turn,
  viewer: Viewer,
  reporting: Reporting,
) {
  const { settings } = turn;
  const trace = new RunTrace(turn.run.id, viewer.agent, turn.run.model);
  const outcome = Promise.withResolvers<boolean>();
  reporting.after(async () =>
    reporting.publishTrace(trace, await outcome.promise),
  );
  let open = true;
  let seq = 0;
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        const emit: Emit = (event) => {
          if (!open) return;
          const data = JSON.stringify({
            ...event,
            runId: turn.run.id,
            seq: ++seq,
          });
          controller.enqueue(
            encoder.encode("event: " + event.type + "\ndata: " + data + "\n\n"),
          );
        };
        let success = false;
        try {
          await execute(req, turn, viewer, emit, trace, settings);
          success = true;
        } catch (error) {
          const problem =
            problemIn(error) ??
            new Problem(
              500,
              "No se pudo completar el turno. Vuelve a intentarlo.",
            );
          trace.errorCode = problem.code;
          await fail(turn.run.id, spent(trace, settings), trace.errorCode);
          emit({
            type: "failed",
            code: trace.errorCode,
            message: problem.message,
          });
        } finally {
          outcome.resolve(success);
          if (open) controller.close();
        }
      },
      cancel() {
        open = false;
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      },
    },
  );
}
function requestedCase(viewer: Viewer, uploads: number, text: string) {
  if (viewer.agent === "kai" && uploads === 0) return priorRequest(text);
}

function recovery(
  turn: Awaited<ReturnType<typeof admit>>,
  reference: ReferenceCode | null,
  uploads: number,
): Input["recovered"] {
  if (turn.duplicate) return;
  if (turn.recovered) return { by: "wording" };
  if (reference && uploads === 0 && turn.message.position === 1)
    return { by: "choice", code: reference };
}

export async function admitRequest(req: Request, id: string, viewer: Viewer) {
  const profile = profiles[viewer.agent];
  const { files, reference, ...input } = await parse(req, profile, id);
  const copied = reference
    ? await referenceDocuments({
        ownerId: viewer.userId,
        conversationId: id,
        code: reference,
      })
    : [];
  const settings = await config();
  const storage = files.length ? objectStorage() : null;
  const deferred = storage || files.some((file) => file.scan);
  const turn = await admit(
    id,
    { ...input, model: settings.model, timeoutMs: profile.limits.timeoutMs },
    [
      ...copied,
      ...(deferred
        ? []
        : files.map(({ id, name, pages }) => ({ id, name, pages }))),
    ],
    // The buyer's explicit choice of a registered tender replaces the guess
    // from the message, so the same documents are never copied twice.
    reference ? undefined : requestedCase(viewer, files.length, input.text),
  );
  return {
    ...turn,
    recovered: recovery(turn, reference, files.length),
    settings,
    storage,
    uploads: deferred ? files : [],
    limits: profile.limits,
  };
}

const saveFailure = (code: "OCR_SAVE" | "ORIGINAL_SAVE") => () => {
  throw new Problem(503, "No se pudo guardar la lectura del archivo.", code);
};
async function archive(
  turn: Turn,
  storage: NonNullable<Turn["storage"]>,
  scans: boolean,
  signal: AbortSignal,
) {
  const { message, uploads } = turn;
  const archived = [];
  for (const file of uploads) {
    if (!file.reused)
      await storage.put(
        originalKey(message.conversationId, file.fingerprint),
        file.bytes,
        signal,
      );
    archived.push({
      id: file.id,
      name: file.name,
      pages: scans ? [] : file.pages,
      originalSha256: file.fingerprint,
    });
  }
  await saveScans(message, archived).catch(saveFailure("ORIGINAL_SAVE"));
}
export async function prepareAttachments(
  turn: Turn,
  signal: AbortSignal,
  trace: RunTrace,
  post: Post = fetch,
) {
  const scans = turn.uploads.some((f) => f.scan);
  if (turn.storage) await archive(turn, turn.storage, scans, signal);
  if (scans) await attachScans(turn, signal, trace, post);
}

const credentials = z.object({
  REDUCTO_API_KEY: z.string().trim().min(1),
  REDUCTO_USD_PER_PAGE: z.coerce.number().min(0.000001).finite(),
});

function checkScanSignal(signal: AbortSignal) {
  if (signal.aborted) throw interrupted(signal);
}
export async function attachScans(
  turn: Turn,
  signal: AbortSignal,
  trace: RunTrace,
  post: Post = fetch,
) {
  if (!turn.uploads.length) return;
  checkScanSignal(signal);
  const config = credentials.safeParse(process.env);
  const { settings } = turn;
  if (settings.mode !== "live" || !config.success)
    throw new Problem(
      503,
      "Reconstrucción incompleta. Para leer escaneos se necesita Reducto en modo en vivo.",
      "OCR_CONFIG",
    );
  const count = turn.uploads.reduce(
    (n, file) => (file.scan ? n + file.pages.length : n),
    0,
  );
  const fee = Math.ceil(count * config.data.REDUCTO_USD_PER_PAGE * 1e6) / 1e6;
  settings.budget.remainingUsd = await reserveScan(
    turn.run.id,
    fee,
    settings.cap,
  );
  trace.charge(fee);
  const files = [];
  for (const { id, name, pages, scan } of turn.uploads) {
    const text = scan
      ? await trace.step("kai", "reducto", () =>
          parseScan(
            scan,
            pages.length,
            turn.limits,
            { signal, key: config.data.REDUCTO_API_KEY },
            post,
          ),
        )
      : pages;
    files.push({ id, name, pages: text });
  }
  checkScanSignal(signal);
  await saveScans(turn.message, files, Boolean(turn.storage)).catch(
    saveFailure("OCR_SAVE"),
  );
}

export async function start(
  req: Request,
  id: string,
  viewer: Viewer,
  reporting: Reporting = { after, publishTrace },
) {
  const turn = await admitRequest(req, id, viewer);
  if (turn.duplicate)
    return Response.json({ runId: turn.run.id, status: turn.run.status });
  return stream(req, turn, viewer, reporting);
}
