import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { defineLimits } from "../src/profile/limits";
import { extractPages } from "../src/server/files";
import { start } from "../src/server/turn";
import { publishTrace } from "../src/server/trace";
import { admit, context, fail, complete, spentUsd } from "../src/server/store";
import { runTurn } from "../src/server/agent";
import { z } from "zod";

vi.mock("next/server", () => ({ after: vi.fn() }));
const viewer = { userId: "user", agent: "kai" } as const;
vi.mock("../src/server/access", () => ({
  session: vi.fn(async () => ({ userId: "user", agent: "kai" })),
}));
vi.mock("../src/server/agent", () => ({
  runTurn: vi.fn(async () => ({ text: "ok", refs: [] })),
}));
vi.mock("../src/server/store", () => ({
  admit: vi.fn(async () => ({
    duplicate: false,
    message: { id: "message", conversationId: "id", text: "abcd" },
    artifact: null,
    run: { id: "run", deadline: new Date(15000), model: "demo" },
  })),
  context: vi.fn(async () => ({ files: [], history: [] })),
  complete: vi.fn(async () => "reply"),
  fail: vi.fn(),
  spentUsd: vi.fn(async () => 0),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AGENT_MODE", "demo");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1000);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
vi.mock("../src/profile", async () => {
  const { defineLimits } = await import("../src/profile/limits");
  return {
    profiles: {
      kai: {
        limits: defineLimits({
          maxFiles: 1,
          maxFileMiB: 1,
          maxMessageChars: 4,
          maxFileChars: 5,
          timeoutMs: 15000,
        }),
      },
    },
  };
});
vi.mock("unpdf", () => ({
  getDocumentProxy: async () => ({ numPages: 2, cleanup: vi.fn() }),
  extractText: async () => ({ text: ["one", "two"] }),
}));

it("preserves the scaffold defaults and isolates profile overrides", () => {
  const initial = defineLimits();
  expect(initial).toMatchObject({
    maxFiles: 3,
    maxFileMiB: 5,
    maxPdfPages: 50,
    maxFileChars: 250000,
    maxMessageChars: 8000,
    maxReadChars: 8000,
    maxModelCalls: 6,
    maxToolCalls: 10,
    timeoutMs: 90000,
    maxOutputTokens: 4096,
  });
  const custom = defineLimits({
    maxFiles: 5,
    maxToolCalls: 70,
    maxReadChars: 16000,
  });
  expect(custom.maxToolCalls).toBe(70);
  expect(custom.maxReadChars).toBe(16000);
  expect(custom.maxMessageChars).toBe(8000);
  expect(initial.maxToolCalls).toBe(10);
});
it("rejects unsafe, fractional, nonpositive or unknown profile values", () => {
  for (const timeoutMs of [0, -1, 1.5, Infinity, NaN, 2147483648])
    expect(() => defineLimits({ timeoutMs })).toThrow(z.ZodError);
  expect(() => defineLimits({ maxFiles: 0 })).toThrow(z.ZodError);
  const typo = { maxFiles: 1, maxPagess: 6 };
  expect(() => defineLimits(typo)).toThrow(z.ZodError);
});
it("checks PDF pages before extraction and preserves the configured error", async () => {
  const file = new File(["%PDF-"], "doc.pdf");
  await expect(
    extractPages(file, defineLimits({ maxPdfPages: 1 })),
  ).rejects.toMatchObject({
    status: 413,
    message: expect.stringContaining("1"),
  });
  await expect(
    extractPages(file, defineLimits({ maxPdfPages: 2 })),
  ).resolves.toEqual(["one", "two"]);
});
it("checks bytes and extracted text independently", async () => {
  const limits = defineLimits({ maxFileMiB: 1, maxFileChars: 3 });
  await expect(
    extractPages(new File(["abc"], "doc.txt"), limits),
  ).resolves.toEqual(["abc"]);
  await expect(
    extractPages(new File(["abcd"], "doc.txt"), limits),
  ).rejects.toMatchObject({ status: 413 });
  await expect(
    extractPages(new File([new Uint8Array(1024 ** 2 + 1)], "doc.txt"), limits),
  ).rejects.toMatchObject({ status: 413 });
});
function turn(text: string, files: string[], size = 1000) {
  const body = new FormData();
  body.set("text", text);
  body.set("requestId", crypto.randomUUID());
  body.set("maxFiles", "999");
  for (const file of files) body.append("files", new File([file], "doc.txt"));
  return new Request("http://localhost/test", {
    method: "POST",
    headers: { "content-length": String(size) },
    body,
  });
}
it("applies the server profile before admission, ignoring client overrides", async () => {
  await expect(start(turn("abcde", []), "id", viewer)).rejects.toThrow(
    z.ZodError,
  );
  await expect(start(turn("abcd", ["a", "b"]), "id", viewer)).rejects.toThrow(
    z.ZodError,
  );
  await expect(
    start(turn("abcd", ["123456"]), "id", viewer),
  ).rejects.toMatchObject({ status: 413 });
  await expect(
    start(turn("abcd", [], 2 * 1024 ** 2 + 1), "id", viewer),
  ).rejects.toMatchObject({ status: 413 });
  expect(admit).not.toHaveBeenCalled();
});
it("uses only the time remaining on the saved deadline after admission", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout");
  const response = await start(turn("abcd", ["12345"]), "id", viewer);
  expect(await response.text()).toContain("event: completed");
  expect(admit).toHaveBeenCalledWith(
    "id",
    expect.objectContaining({ timeoutMs: 15000 }),
    [expect.objectContaining({ pages: ["12345"] })],
    undefined,
  );
  expect(timeout).toHaveBeenCalledWith(14000);
  expect(complete).toHaveBeenCalledOnce();
});
it("does not start work on an expired turn", async () => {
  vi.setSystemTime(15000);
  const response = await start(turn("abcd", []), "id", viewer);
  const events = await response.text();
  expect(events).toContain("event: failed");
  expect(events).toContain("Se agotó el tiempo del turno.");
  expect(fail).toHaveBeenCalledWith(
    "run",
    {
      usage: { input: 0, output: 0 },
      costUsd: 0,
    },
    undefined,
  );
  expect(context).not.toHaveBeenCalled();
  expect(runTurn).not.toHaveBeenCalled();
});
it("offers a retry without guessing the cause of an unexpected turn failure", async () => {
  vi.mocked(runTurn).mockRejectedValueOnce(new Error("Internal detail"));
  const response = await start(turn("abcd", []), "id", viewer);
  const events = await response.text();
  expect(events).toContain("event: failed");
  expect(events).toContain(
    "No se pudo completar el turno. Vuelve a intentarlo.",
  );
  expect(events).not.toMatch(/configuración|Internal detail/);
  expect(complete).not.toHaveBeenCalled();
});
it("keeps an admitted turn running and reports its outcome once after the browser disconnects", async () => {
  const loading = Promise.withResolvers<Awaited<ReturnType<typeof context>>>();
  vi.mocked(context).mockReturnValueOnce(loading.promise);
  const reload = new AbortController();
  const req = new Request(turn("abcd", []), { signal: reload.signal });
  const responseClosed = new Set<() => Promise<void>>();
  const sink = { captureAi: vi.fn(), captureLog: vi.fn(), flush: vi.fn() };
  const response = await start(req, "id", viewer, {
    after: (callback) => responseClosed.add(callback),
    publishTrace: (trace, success) => publishTrace(trace, success, sink),
  });
  reload.abort();
  await response.body?.cancel();
  const published = Promise.all([...responseClosed].map((after) => after()));
  loading.resolve({
    recentCitations: [],
    files: [],
    history: [],
    summary: "",
    accountNotes: undefined,
  });
  await published;
  expect(complete).toHaveBeenCalledOnce();
  expect(fail).not.toHaveBeenCalled();
  expect(sink.captureLog).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      body: "agent_turn",
      attributes: expect.objectContaining({ run_id: "run", success: true }),
    }),
  );
});
function live(capUsd: string) {
  vi.stubEnv("AGENT_MODE", "live");
  vi.stubEnv("OPENAI_MODEL", "gpt-test");
  vi.stubEnv("OPENAI_API_KEY", "key");
  vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "2");
  vi.stubEnv("OPENAI_OUTPUT_USD_PER_MTOK", "8");
  vi.stubEnv("SPEND_CAP_USD", capUsd);
}
it("refuses a live turn once the deployment spent its cap", async () => {
  live("5");
  vi.mocked(spentUsd).mockResolvedValueOnce(5);
  await expect(start(turn("abcd", []), "id", viewer)).rejects.toMatchObject({
    status: 429,
  });
  expect(admit).not.toHaveBeenCalled();
});
it("hands the remaining budget to a live turn", async () => {
  live("5");
  vi.mocked(spentUsd).mockResolvedValueOnce(2);
  const response = await start(turn("abcd", []), "id", viewer);
  expect(await response.text()).toContain("event: completed");
  expect(vi.mocked(runTurn).mock.calls[0][6]).toEqual({
    price: { inputUsdPerMTok: 2, outputUsdPerMTok: 8 },
    remainingUsd: 3,
  });
});
