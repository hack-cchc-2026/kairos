import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../src/server/api";
import { session } from "../src/server/access";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { attachments, runs, conversations } from "../src/server/schema";
import { context, fail, readThread } from "../src/server/store";
import { start, admitRequest, prepareAttachments } from "../src/server/turn";
import { RunTrace } from "../src/server/trace";
import { pdf } from "./pdf.mjs";

vi.mock("next/server", () => ({ after: vi.fn() }));
const bytes = new Map<string, Uint8Array>();
const put = vi.fn(async (key: string, body: Uint8Array) => {
  bytes.set(key, body);
});
const get = vi.fn(async (key: string) => bytes.get(key));
vi.mock("../src/server/object-storage", () => ({
  objectStorage: () => ({ put, get }),
}));
vi.mock("../src/server/access", async (load) => ({
  ...(await load<typeof import("../src/server/access")>()),
  session: vi.fn(),
}));
afterAll(() => db.$client.end());
afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.clearAllMocks();
  bytes.clear();
  vi.stubEnv("AGENT_MODE", "demo");
});
async function account(role: "buyer" | "supplier" = "buyer") {
  const userId = crypto.randomUUID();
  await db.insert(user).values({
    id: userId,
    name: "Test",
    email: userId + "@example.invalid",
    role,
  });
  const [chat] = await db.insert(conversations).values({ userId }).returning();
  const viewer = { userId, agent: role === "buyer" ? "kai" : "bob" } as const;
  vi.mocked(session).mockResolvedValue(viewer);
  return { id: chat.id, viewer };
}
function request(file: File | string, requestId = crypto.randomUUID()) {
  const body = new FormData();
  body.set("requestId", requestId);
  body.set("text", "Lee el adjunto");
  if (typeof file === "string") body.set("originalId", file);
  else body.set("files", file);
  return new Request("http://localhost/api", {
    method: "POST",
    body,
    headers: { "content-length": "9000" },
  });
}
async function processFile(
  chat: Awaited<ReturnType<typeof account>>,
  input: Request,
) {
  const turn = await admitRequest(input, chat.id, chat.viewer);
  if (turn.duplicate) throw Error("duplicate");
  try {
    await prepareAttachments(
      turn,
      AbortSignal.timeout(5000),
      new RunTrace(turn.run.id, "kai", "demo"),
    );
  } finally {
    await fail(turn.run.id, { usage: { input: 0, output: 0 }, costUsd: 0 });
  }
}
it("keeps exact private bytes, scopes reads, and reprocesses without replacing evidence", async () => {
  const chat = await account();
  const file = new File(["¡Hola!\r\n"], "prueba ñ.txt");
  const id = crypto.randomUUID();
  await processFile(chat, request(file, id));
  const thread = await readThread(chat.id);
  const original = thread.files[0].originalId;
  if (!original) throw Error("missing original");
  expect(put).toHaveBeenCalledOnce();
  expect([...bytes.keys()][0]).not.toContain(file.name);
  expect(
    (await admitRequest(request(file, id), chat.id, chat.viewer)).duplicate,
  ).toBe(true);
  expect(put).toHaveBeenCalledOnce();
  const path = (conversation: string) =>
    "/api/conversations/" + conversation + "/originals/" + original;
  const response = await api.request(path(chat.id));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("content-disposition")).toContain(
    "prueba%20%C3%B1.txt",
  );
  expect(await response.text()).toBe(await file.text());
  await processFile(chat, request(original));
  const { files } = await context(chat.id);
  expect(files.map((f) => f.pages)).toEqual([["¡Hola!\r\n"], ["¡Hola!\r\n"]]);
  expect(files[0].id).not.toBe(files[1].id);
  expect(put).toHaveBeenCalledOnce();
  const other = await account();
  get.mockClear();
  expect((await api.request(path(chat.id))).status).toBe(404);
  expect((await api.request(path(other.id))).status).toBe(404);
  await expect(
    admitRequest(request(original), other.id, other.viewer),
  ).rejects.toMatchObject({ status: 404 });
  expect(get).not.toHaveBeenCalled();
  vi.mocked(session).mockResolvedValue(chat.viewer);
  get.mockResolvedValueOnce(new Uint8Array([1]));
  expect((await api.request(path(chat.id))).status).toBe(503);
});
it("retains a scanned original when OCR is unavailable, without authorizing a citation", async () => {
  const chat = await account();
  const scan = new File(
    [pdf([""], { page: 1, hex: "789c636060000000030001" })],
    "scan.pdf",
  );
  await expect(processFile(chat, request(scan))).rejects.toThrow(/Reducto/);
  const archived = (await readThread(chat.id)).files[0];
  expect(archived.originalId).toBeTruthy();
  expect(archived.processed).toBe(false);
  expect((await context(chat.id)).files).toEqual([]);
});
it("does not expose a broken download or index pages on a failed upload", async () => {
  const chat = await account();
  put.mockRejectedValueOnce(new Error("storage unavailable"));
  await expect(
    processFile(chat, request(new File(["Texto"], "archivo.txt"))),
  ).rejects.toThrow();
  expect((await readThread(chat.id)).files).toEqual([]);
  expect((await context(chat.id)).files).toEqual([]);
});

it("reports the OCR configuration code on the stream and keeps it on the failed run", async () => {
  const chat = await account();
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost");

  const response = await start(
    request(new File([pdf([""])], "blank.pdf")),
    chat.id,
    chat.viewer,
  );
  const stream = await response.text();
  expect(stream).toContain('"code":"OCR_CONFIG"');
  expect(stream).not.toContain("blank.pdf");

  const [run] = await db
    .select()
    .from(runs)
    .where(eq(runs.conversationId, chat.id));
  expect(run.errorCode).toBe("OCR_CONFIG");
});

it("stores an OCR page once and keeps it on reprocessing failure", async () => {
  vi.stubEnv("AGENT_MODE", "live");
  vi.stubEnv("OPENAI_API_KEY", "unused");
  vi.stubEnv("OPENAI_MODEL", "synthetic");
  vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "1");
  vi.stubEnv("OPENAI_OUTPUT_USD_PER_MTOK", "1");
  vi.stubEnv("REDUCTO_API_KEY", "unused");
  vi.stubEnv("REDUCTO_USD_PER_PAGE", "0.001");
  const chat = await account();
  const turn = await admitRequest(
    request(new File([pdf([""])], "scan.pdf")),
    chat.id,
    chat.viewer,
  );
  if (turn.duplicate) throw Error("unexpected replay");
  const post = async (url: string) =>
    url.endsWith("/upload")
      ? Response.json({ file_id: "reducto://test" })
      : Response.json({
          usage: { num_pages: 1 },
          result: {
            chunks: [
              {
                blocks: [
                  {
                    type: "Text",
                    content: "Dato de la fuente",
                    bbox: { page: 1 },
                  },
                ],
              },
            ],
          },
        });
  await prepareAttachments(
    turn,
    AbortSignal.timeout(5000),
    new RunTrace(turn.run.id, "kai", "test"),
    post,
  );
  const { files } = await context(chat.id);
  expect(files).toHaveLength(1);
  expect(files[0].pages).toEqual(["Dato de la fuente"]);
  await fail(turn.run.id, { usage: { input: 0, output: 0 }, costUsd: 0.001 });
  vi.stubEnv("REDUCTO_API_KEY", "");
  await expect(processFile(chat, request(files[0].id))).rejects.toMatchObject({
    code: "OCR_CONFIG",
  });
  expect((await context(chat.id)).files).toEqual(files);
  expect(put).toHaveBeenCalledOnce();
});

it("preserves the extension of long names on a second read", async () => {
  const chat = await account();
  const name = "a".repeat(175) + "📎documento.txt";
  await processFile(chat, request(new File(["Texto"], name)));
  const [stored] = (await readThread(chat.id)).files;
  if (!stored.originalId) throw Error("missing original");
  expect(stored.name).toMatch(/\.txt$/);
  expect(stored.name.length).toBeLessThanOrEqual(180);
  expect(() => encodeURIComponent(stored.name)).not.toThrow();
  await processFile(chat, request(stored.originalId));
  expect((await context(chat.id)).files).toHaveLength(2);
});

it("serves a kept PDF in line, only to its owner and only as a PDF", async () => {
  const chat = await account();
  const bytesOf = pdf(["Acta de adjudicación", "Monto adjudicado"]);
  await processFile(chat, request(new File([bytesOf], "acta ñ.pdf")));
  const [file] = (await readThread(chat.id)).files;
  if (!file.originalId) throw Error("missing original");
  const view = (conversation: string, id = file.originalId) =>
    "/api/conversations/" + conversation + "/originals/" + id + "/view";

  const response = await api.request(view(chat.id));
  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": "inline; filename*=UTF-8''acta%20%C3%B1.pdf",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "frame-ancestors 'self'",
  });
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(
    new Uint8Array(bytesOf),
  );

  await db
    .update(attachments)
    .set({ name: "Acta renombrada.pdf" })
    .where(eq(attachments.id, file.originalId));
  const renamed = await api.request(view(chat.id));
  expect(renamed.status).toBe(200);
  expect(renamed.headers.get("content-disposition")).toBe(
    "inline; filename*=UTF-8''Acta%20renombrada.pdf",
  );

  get.mockClear();
  expect((await api.request(view(chat.id, crypto.randomUUID()))).status).toBe(
    404,
  );
  expect((await api.request(view(chat.id, "acta.pdf"))).status).toBe(400);
  const other = await account();
  expect((await api.request(view(chat.id))).status).toBe(404);
  expect((await api.request(view(other.id))).status).toBe(404);
  expect(get).not.toHaveBeenCalled();

  vi.mocked(session).mockResolvedValue(chat.viewer);
  get.mockResolvedValueOnce(new Uint8Array([1]));
  expect((await api.request(view(chat.id))).status).toBe(503);
});

it("refuses to show in line an original that is not a PDF, whatever its name", async () => {
  const chat = await account();
  await processFile(chat, request(new File(["¡Hola!"], "nota.txt")));
  const [file] = (await readThread(chat.id)).files;
  if (!file.originalId) throw Error("missing original");
  const path =
    "/api/conversations/" + chat.id + "/originals/" + file.originalId;

  const refused = await api.request(path + "/view");
  expect(refused.status).toBe(415);
  expect(refused.headers.get("content-type")).toContain("application/json");
  await db
    .update(attachments)
    .set({ name: "nota.pdf" })
    .where(eq(attachments.id, file.originalId));
  expect((await api.request(path + "/view")).status).toBe(415);
  expect((await api.request(path)).status).toBe(200);
});

it("opens a supplier's own PDF in line and never a buyer's, even by its id", async () => {
  const buyer = await account();
  await processFile(buyer, request(new File([pdf(["Acta"])], "acta.pdf")));
  const [buyerFile] = (await readThread(buyer.id)).files;
  const supplier = await account("supplier");
  await processFile(
    supplier,
    request(new File([pdf(["Certificado"])], "certificado.pdf")),
  );
  const [ownFile] = (await readThread(supplier.id)).files;
  if (!buyerFile.originalId || !ownFile.originalId)
    throw Error("missing original");
  const view = (conversation: string, id: string) =>
    "/api/conversations/" + conversation + "/originals/" + id + "/view";

  const own = await api.request(view(supplier.id, ownFile.originalId));
  expect(own.status).toBe(200);
  expect(own.headers.get("content-type")).toBe("application/pdf");

  get.mockClear();
  expect(
    (await api.request(view(supplier.id, buyerFile.originalId))).status,
  ).toBe(404);
  expect((await api.request(view(buyer.id, buyerFile.originalId))).status).toBe(
    404,
  );
  expect(get).not.toHaveBeenCalled();
});
