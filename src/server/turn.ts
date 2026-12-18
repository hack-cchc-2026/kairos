import { after } from "next/server";
import { RunTrace, publishTrace } from "./trace";
import { createHash } from "node:crypto";
import { z } from "zod";
import { profile } from "../profile";
import { type Emit, runTurn } from "./agent";
import { verifySources, Problem, extractPages } from "./files";
import { admit, complete, context, fail } from "./store";
import { session } from "./access";

async function parse(req: Request) {
  const { limits } = profile;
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
  const uploads = z
    .array(z.file())
    .max(limits.maxFiles)
    .parse(data.getAll("files"));
  const hash = createHash("sha256").update(JSON.stringify(text));
  const files = await Promise.all(
    uploads.map(async (file) => {
      const name = file.name.replace(/[\\/]/g, "_").slice(0, 180);
      const pages = await extractPages(file, limits);
      return { name, pages, id: crypto.randomUUID() };
    }),
  );
  for (const { name, pages } of files)
    hash.update(JSON.stringify([name, pages]));
  return { text, requestId, files, inputHash: hash.digest("hex") };
}
function config() {
  if (process.env.AGENT_MODE === "demo") return { mode: "demo", model: "demo" };
  if (!process.env.OPENAI_MODEL || !process.env.OPENAI_API_KEY)
    throw new Problem(503, "Falta configurar el modelo.");
  return { mode: "live", model: process.env.OPENAI_MODEL };
}
type Turn = Extract<Awaited<ReturnType<typeof admit>>, { duplicate: false }>;
async function execute(
  req: Request,
  turn: Turn,
  userId: string,
  emit: Emit,
  trace: RunTrace,
) {
  const { message, artifact } = turn;
  const remaining = turn.run.deadline.getTime() - Date.now();
  if (remaining <= 0) throw new Problem(408, "Se agotó el tiempo del turno.");
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(remaining)]);
  emit({ type: "started", messageId: message.id });
  const input = await context(message.conversationId);
  signal.throwIfAborted();
  const result = await runTurn(
    { ...input, artifact, text: message.text },
    profile,
    signal,
    emit,
    config().mode,
    trace,
  );
  signal.throwIfAborted();
  if ((await session(req.headers)) !== userId)
    throw new Problem(401, "La sesión venció.");
  const sources = verifySources(result.refs, input.files);
  const warning =
    sources.length !== result.refs.length
      ? "\nNo se pudo comprobar alguna de las fuentes."
      : "";
  const messageId = await complete(message, {
    ...result,
    text: result.text + warning,
    sources,
    base: artifact,
  });
  emit({ type: "completed", messageId });
}
function stream(req: Request, turn: Turn, userId: string) {
  const trace = new RunTrace(turn.run.id, turn.run.model);
  let success = false;
  after(() => publishTrace(trace, success));
  let seq = 0;
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        const emit: Emit = (event) => {
          if (controller.desiredSize === null) return;
          const data = JSON.stringify({
            ...event,
            runId: turn.run.id,
            seq: ++seq,
          });
          controller.enqueue(
            encoder.encode("event: " + event.type + "\ndata: " + data + "\n\n"),
          );
        };
        try {
          await execute(req, turn, userId, emit, trace);
          success = true;
        } catch (error) {
          await fail(turn.run.id);
          emit({
            type: "failed",
            message:
              error instanceof Problem
                ? error.message
                : "No se pudo completar el turno. Revisá la configuración.",
          });
        } finally {
          if (controller.desiredSize !== null) controller.close();
        }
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
export async function start(req: Request, id: string, userId: string) {
  const { files, ...input } = await parse(req);
  const turn = await admit(
    id,
    { ...input, model: config().model, timeoutMs: profile.limits.timeoutMs },
    files,
  );
  if (turn.duplicate)
    return Response.json({ runId: turn.run.id, status: turn.run.status });
  return stream(req, turn, userId);
}
