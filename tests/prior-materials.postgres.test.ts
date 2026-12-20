import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { reconstructTender } from "../src/profile/kai/history-analyst";
import { registerNeed } from "../src/profile/kai/tender";
import { noPaidCalls, type Caller } from "../src/profile/schemas";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import {
  artifacts,
  attachments,
  conversations,
  tenders,
} from "../src/server/schema";
import {
  admit,
  complete,
  context,
  originalRecord,
  readThread,
} from "../src/server/store";
import {
  readFicha,
  registerConversationNeed,
} from "../src/server/tender-store";
import { admitRequest } from "../src/server/turn";
import type { DocumentText } from "../src/shared/contracts";
import {
  pageText,
  previousTenderDocuments,
} from "../src/tenders/demo-previous";

afterAll(() => db.$client.end());
afterEach(() => vi.unstubAllEnvs());

const repro =
  "Prepara una nueva licitación con base a la anterior de limpieza de quebradas, con anexos editables";
const code = "2345-96-LR26";
const byCode = "Reutiliza la licitación anterior " + code;
type Upload = Omit<DocumentText, "id">;
const real: Upload[] = previousTenderDocuments.map((document) => ({
  name: document.name.replace(" (sintético)", ""),
  pages: document.pages.map(
    (page, index) =>
      (index === 0 ? "ID de la licitación: " + code + ".\n" : "") +
      page.map(({ text }) => text).join("\n"),
  ),
}));
const recode = (files: Upload[], to: string) =>
  files.map(({ name, pages }) => ({
    name: name.replaceAll(code, to),
    pages: pages.map((page) => page.replaceAll(code, to)),
  }));
const amended: Upload[] = real.map((file, index) =>
  index === 0
    ? { ...file, pages: [...file.pages, "Adenda: plazo de doce meses."] }
    : file,
);
const strays: Upload[] = [
  { name: "Notas.pdf", pages: ["Notas sobre la limpieza de quebradas."] },
  {
    name: "Ilegible.pdf",
    pages: [
      "Código de la licitación: " + code + " y 99X. Limpieza de quebradas.",
    ],
  },
  {
    name: "Reemplazo.pdf",
    pages: ["Licitación " + code + " reemplaza a 2345-95-LR25 en quebradas."],
  },
];
const synthetic: Upload[] = previousTenderDocuments.map((document) => ({
  name: document.name,
  pages: document.pages.map(pageText),
}));
const greenAreas: Upload[] = [
  {
    name: "Bases áreas verdes.pdf",
    pages: ["Licitación 1111-11-LE26. Mantenimiento de áreas verdes."],
  },
];

function useMode(mode: "demo" | "live") {
  vi.stubEnv("AGENT_MODE", mode);
  vi.stubEnv("OPENAI_MODEL", "synthetic");
  vi.stubEnv("OPENAI_API_KEY", "unused");
  vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "1");
  vi.stubEnv("OPENAI_OUTPUT_USD_PER_MTOK", "1");
}
async function buyer(role: "buyer" | "supplier" = "buyer") {
  const id = crypto.randomUUID();
  await db.insert(user).values({
    id,
    name: "Comprador",
    role,
    email: id + "@example.invalid",
  });
  return id;
}
async function chat(ownerId: string) {
  const [row] = await db
    .insert(conversations)
    .values({ userId: ownerId })
    .returning({ id: conversations.id });
  return row.id;
}
async function priorCase(ownerId: string, files: Upload[], tender?: string) {
  const id = await chat(ownerId);
  await addFiles(id, files);
  if (tender) {
    await registerConversationNeed(
      { id, ownerId },
      { previousTender: tender, changes: [] },
    );
    await db
      .update(conversations)
      .set({ title: "Licitación " + tender })
      .where(eq(conversations.id, id));
  }
  return id;
}
async function addFiles(id: string, files: Upload[]) {
  const turn = await admit(
    id,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: "Reconstruye la licitación anterior.",
      model: "demo",
      timeoutMs: 60000,
    },
    files.map((file) => ({ ...file, id: crypto.randomUUID() })),
  );
  if (turn.duplicate) throw new Error("Unexpected replay");
  await complete(turn.message, {
    text: "Listo.",
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: turn.artifact,
  });
}
function request(text: string, requestId = crypto.randomUUID()) {
  const form = new FormData();
  form.set("requestId", requestId);
  form.set("text", text);
  return new Request("http://localhost/test", {
    method: "POST",
    body: form,
    headers: { "content-length": "1000" },
  });
}
async function ask(
  ownerId: string,
  id: string,
  text: string,
  requestId?: string,
) {
  return admitRequest(request(text, requestId), id, {
    userId: ownerId,
    agent: "kai",
  });
}
const byName = (files: Upload[]) =>
  files
    .map(({ name, pages }) => ({ name, pages }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
const uploads = async (id: string) => byName((await context(id)).files);

it.each(["demo", "live"] as const)(
  "K14 copies the buyer's unique real prior case into a new %s request",
  async (mode) => {
    useMode(mode);
    const owner = await buyer();
    const source = await priorCase(owner, real, code);
    const copy = await priorCase(owner, real, code);
    await priorCase(owner, synthetic, code);
    await priorCase(owner, greenAreas, "1111-11-LE26");
    await priorCase(await buyer(), real, code);
    const current = await chat(owner);

    const turn = await ask(owner, current, repro);
    if (turn.duplicate) throw new Error("Unexpected replay");

    expect(await uploads(current)).toEqual(byName(real));
    const sourceIds = new Set(
      [...(await context(source)).files, ...(await context(copy)).files].map(
        (f) => f.id,
      ),
    );
    const copied = (await context(current)).files;
    expect(copied.some((file) => sourceIds.has(file.id))).toBe(false);
    const thread = await readThread(current);
    expect(thread.files).toHaveLength(real.length);
    for (const file of thread.files)
      expect(file).toMatchObject({
        messageId: turn.message.id,
        originalId: null,
        processed: true,
      });
    expect(
      await db
        .select()
        .from(tenders)
        .where(eq(tenders.conversationId, current)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.conversationId, current)),
    ).toEqual([]);
    expect(await uploads(source)).toEqual(byName(real));
  },
);

it("K14 keeps one copy when the request is retried or resent", async () => {
  useMode("demo");
  const owner = await buyer();
  await priorCase(owner, [...real, real[0]], code);
  const current = await chat(owner);
  const requestId = crypto.randomUUID();

  const first = await ask(owner, current, repro, requestId);
  if (first.duplicate) throw new Error("Unexpected replay");
  expect(await uploads(current)).toEqual(byName(real));
  expect(await ask(owner, current, repro, requestId)).toMatchObject({
    duplicate: true,
  });
  await complete(first.message, {
    text: "Listo.",
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: first.artifact,
  });
  await ask(owner, current, repro);

  const rows = await db
    .select({ id: attachments.id })
    .from(attachments)
    .where(eq(attachments.conversationId, current));
  expect(rows).toHaveLength(real.length);
});

it("K14 picks the prior case by its code when the buyer names it", async () => {
  useMode("demo");
  const owner = await buyer();
  await priorCase(owner, greenAreas, "1111-11-LE26");
  await priorCase(owner, real, code);
  const current = await chat(owner);

  await ask(owner, current, byCode);

  expect(await uploads(current)).toEqual(byName(real));
});

it.each([repro, byCode])(
  "K14 copies only the files that declare the case's code: %s",
  async (text) => {
    useMode("demo");
    const owner = await buyer();
    await priorCase(owner, [...real, ...strays, ...greenAreas], code);
    const current = await chat(owner);

    await ask(owner, current, text);

    expect(await uploads(current)).toEqual(byName(real));
  },
);

it("K14 copies nothing into a conversation that already has turns", async () => {
  useMode("demo");
  const owner = await buyer();
  await priorCase(owner, real, code);
  const current = await chat(owner);
  const first = await ask(owner, current, "Hola");
  if (first.duplicate) throw new Error("Unexpected replay");
  await complete(first.message, {
    text: "Hola.",
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: first.artifact,
  });

  await ask(owner, current, repro);

  expect(await uploads(current)).toEqual([]);
});

it("K14 copies nothing for an account that is not a buyer", async () => {
  useMode("demo");
  const owner = await buyer("supplier");
  await priorCase(owner, real, code);
  const current = await chat(owner);

  await ask(owner, current, repro);

  expect(await uploads(current)).toEqual([]);
});

it.each([
  [
    "two real cases with different codes share the subject",
    [real, recode(real, "2345-97-LR26")],
    repro,
  ],
  ["two real cases with the same code differ", [real, amended], repro],
  ["no file declares the code readably and alone", [strays], repro],
  ["only the chat and its need name the code", [greenAreas], byCode],
  [
    "the requested code only appears inside another code",
    [real],
    "Reutiliza la licitación anterior 345-96-LR26",
  ],
  ["only a synthetic case matches", [synthetic, greenAreas], repro],
  [
    "the request does not ask to reuse",
    [real],
    "crea una licitación de quebradas",
  ],
] as const)("K14 copies nothing when %s", async (_, cases, text) => {
  useMode("demo");
  const owner = await buyer();
  for (const files of cases) await priorCase(owner, files, code);
  await priorCase(await buyer(), real, code);
  const current = await chat(owner);

  await ask(owner, current, text);

  expect(await uploads(current)).toEqual([]);
});

it("K14 lets the guided review convert the recovered pages", async () => {
  useMode("demo");
  const owner = await buyer();
  await priorCase(owner, real, code);
  const current = await chat(owner);
  await ask(owner, current, repro);
  const { files } = await context(current);
  const as = (caller: Caller) => ({
    signal: AbortSignal.timeout(10000),
    caller,
    conversation: { id: current, ownerId: owner },
    files,
    paid: noPaidCalls,
  });

  await registerNeed.run(
    { previousTender: code, changes: [], guided: true },
    as({ agent: "kai", subagent: null }),
  );
  await reconstructTender.run(
    { facts: [] },
    as({ agent: "kai", subagent: "history-analyst" }),
  );

  const blocks = (await readFicha(current))?.review?.blocks ?? [];
  const recovered = new Set(files.map((file) => file.id));
  expect(blocks.length).toBeGreaterThan(0);
  expect(blocks.every((b) => recovered.has(b.source.attachmentId))).toBe(true);
});

async function retainOriginals(id: string) {
  await db
    .update(attachments)
    .set({
      originalSha256: sql`encode(sha256(convert_to(${attachments.id}::text, 'UTF8')), 'hex')`,
    })
    .where(eq(attachments.conversationId, id));
}
const fileIds = async (id: string) =>
  new Map((await context(id)).files.map((file) => [file.name, file.id]));
const pdfSources = async (id: string) =>
  (await readThread(id)).files
    .map(({ name, originalId, pdfSource }) => ({ name, originalId, pdfSource }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
async function sourcesFrom(root: string, current: string) {
  const roots = await fileIds(root);
  const copies = await fileIds(current);
  return byName(real).map(({ name }) => ({
    name,
    originalId: null,
    pdfSource: {
      attachmentId: roots.get(name),
      conversationId: root,
      localId: copies.get(name),
    },
  }));
}
const pdfless = (files: Upload[]) =>
  byName(files).map(({ name }) => ({
    name,
    originalId: null,
    pdfSource: undefined,
  }));

it("#110 points each copy at the buyer's retained PDF without archiving it again", async () => {
  useMode("demo");
  const owner = await buyer();
  const source = await priorCase(owner, real, code);
  await retainOriginals(source);
  const current = await chat(owner);

  await ask(owner, current, repro);

  expect(await pdfSources(current)).toEqual(await sourcesFrom(source, current));
  for (const { pdfSource } of (await readThread(current)).files) {
    if (!pdfSource) throw new Error("Missing PDF source");
    await expect(
      originalRecord(pdfSource.conversationId, pdfSource.attachmentId),
    ).resolves.toMatchObject({
      digest: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  }
  for (const file of (await context(current)).files)
    expect(file).toStrictEqual({
      id: file.id,
      name: file.name,
      pages: file.pages,
    });
});

it("#110 points a copy of a copy at the root original", async () => {
  useMode("demo");
  const owner = await buyer();
  const root = await priorCase(owner, real, code);
  await retainOriginals(root);
  const first = await chat(owner);
  await ask(owner, first, repro);
  await addFiles(root, synthetic);
  const second = await chat(owner);

  await ask(owner, second, repro);

  expect(await uploads(second)).toEqual(byName(real));
  expect(await pdfSources(second)).toEqual(await sourcesFrom(root, second));
});

it.each([
  ["was not retained", real, false],
  [
    "is not a PDF",
    real.map((file) => ({ ...file, name: file.name.replace(/pdf$/, "txt") })),
    true,
  ],
] as const)(
  "#110 offers no PDF source when the original %s",
  async (_, files, retained) => {
    useMode("demo");
    const owner = await buyer();
    const source = await priorCase(owner, files, code);
    if (retained) await retainOriginals(source);
    const current = await chat(owner);

    await ask(owner, current, repro);

    expect(await uploads(current)).toEqual(byName(files));
    expect(await pdfSources(current)).toEqual(pdfless(files));
  },
);

it.each([
  ["owned by another buyer", "buyer"],
  ["between a supplier's chats", "supplier"],
] as const)("#110 hides a recorded source %s", async (_, role) => {
  useMode("demo");
  const owner = await buyer(role);
  const outsider = role === "buyer" ? await buyer() : owner;
  const foreign = await priorCase(outsider, real);
  await retainOriginals(foreign);
  const [target] = await db
    .select({ id: attachments.id })
    .from(attachments)
    .where(eq(attachments.conversationId, foreign));
  const current = await priorCase(owner, real);
  await db
    .update(attachments)
    .set({ sourceAttachmentId: target.id })
    .where(eq(attachments.conversationId, current));

  expect(await pdfSources(current)).toEqual(pdfless(real));
});

it("#110 keeps the bytes with the source of a copy", async () => {
  const owner = await buyer();
  const source = await priorCase(owner, real.slice(0, 1));
  const [file] = await db
    .select()
    .from(attachments)
    .where(eq(attachments.conversationId, source));
  const copy = (sourceAttachmentId: string, originalSha256?: string) =>
    db.insert(attachments).values({
      conversationId: source,
      messageId: file.messageId,
      name: file.name,
      sourceAttachmentId,
      originalSha256,
    });

  await expect(copy(file.id, "a".repeat(64))).rejects.toMatchObject({
    cause: { code: "23514" },
  });
  await expect(copy(crypto.randomUUID())).rejects.toMatchObject({
    cause: { code: "23503" },
  });
});
