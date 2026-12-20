import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../src/server/api";
import { Problem } from "../src/server/files";
import { session, authorize } from "../src/server/access";
import { preferences, savePreferences } from "../src/server/memory-store";
import { start } from "../src/server/turn";
import { bodyFromText } from "../src/shared/univer";

vi.mock("../src/server/access", () => ({
  session: vi.fn(),
  authorize: vi.fn(),
}));
vi.mock("../src/server/memory-store", () => ({
  preferences: vi.fn(),
  savePreferences: vi.fn(),
}));
vi.mock("../src/server/turn", () => ({ start: vi.fn() }));
vi.mock("../src/server/store", () => ({
  saveRevision: vi.fn(async () => ({ revision: 2 })),
  readThread: vi.fn(),
  claimReply: vi.fn(),
}));
const origin = "http://localhost:3010";
const userId = "owner";
const viewer = { userId, agent: "bob" } as const;
const path = "/api/conversations/thread/turns";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.mocked(session).mockResolvedValue(viewer);
  vi.mocked(authorize).mockResolvedValue("thread");
});
it("rejects cross-origin writes before session or agent work", async () => {
  const response = await api.request(path, {
    method: "POST",
    headers: { origin: "https://foreign.test" },
  });
  expect(response.status).toBe(403);
  expect(session).not.toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();
});
it("keeps memory private and rejects invalid JSON before storing preferences", async () => {
  vi.mocked(preferences).mockResolvedValue({ enabled: false, notes: "" });
  const response = await api.request("/api/memory");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(preferences).toHaveBeenCalledWith(userId);
  for (const body of [
    "{",
    JSON.stringify({ enabled: true, notes: "test", userId: "other" }),
  ]) {
    const invalid = await api.request("/api/memory", {
      method: "POST",
      body,
      headers: { origin, "content-type": "application/json" },
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ message: "Revisá los datos." });
  }
  expect(savePreferences).not.toHaveBeenCalled();
});
it("passes the original upload, cancellation signal and event stream through Hono", async () => {
  const body = new FormData();
  body.set("text", "test");
  const req = new Request(origin + path, {
    method: "POST",
    headers: { origin },
    body,
  });
  const reply = new Response("event: started\n\n", {
    headers: { "content-type": "text/event-stream" },
  });
  vi.mocked(start).mockResolvedValue(reply);
  const response = await api.request(req);
  expect(authorize).toHaveBeenCalledWith(userId, "thread");
  expect(start).toHaveBeenCalledWith(req, "thread", viewer);
  expect(req.bodyUsed).toBe(false);
  expect(response.body).toBe(reply.body);
  expect(response.headers.get("content-type")).toBe("text/event-stream");
});
it("rejects unknown conversations and hides unexpected errors", async () => {
  vi.mocked(authorize).mockRejectedValueOnce(
    new Problem(404, "Conversación no disponible."),
  );
  const missing = await api.request(path, {
    method: "POST",
    headers: { origin },
  });
  expect(missing.status).toBe(404);
  expect(start).not.toHaveBeenCalled();
  vi.mocked(session).mockRejectedValueOnce(new Error("secret"));
  const response = await api.request("/api/conversations");
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("secret");
});
it("retains method and route errors without authenticating unknown endpoints", async () => {
  expect((await api.request(path)).status).toBe(405);
  expect((await api.request("/api/unrelated")).status).toBe(404);
  expect(session).not.toHaveBeenCalled();
});
const revision = <T extends { title: string }>(value: T) =>
  api.request("/api/conversations/thread/artifacts/doc/revisions", {
    method: "POST",
    headers: { origin },
    body: JSON.stringify(value),
  });
it("saves the editor's Univer document after authorizing the conversation", async () => {
  const { saveRevision } = await import("../src/server/store");
  const document = bodyFromText("Plazo\nHola");
  const sdk = {
    ...document,
    tables: [],
    customRanges: [],
    payloads: { x: "y" },
  };
  const response = await revision({
    title: "Plazo",
    document: sdk,
    baseRevision: 1,
  });
  expect(response.status).toBe(201);
  expect(authorize).toHaveBeenCalledWith(userId, "thread");
  expect(saveRevision).toHaveBeenCalledWith("thread", "doc", 1, {
    title: "Plazo",
    document,
  });
});
it("refuses the plain text body and documents outside the Univer subset", async () => {
  const { saveRevision } = await import("../src/server/store");
  const document = bodyFromText("Plazo");
  const link = { startIndex: 0, endIndex: 1, rangeId: "r", rangeType: 0 };
  for (const value of [
    { title: "Plazo", body: "Plazo", baseRevision: 1 },
    { title: "Plazo", document, body: "Plazo", baseRevision: 1 },
    {
      title: "Plazo",
      document: { ...document, dataStream: "Plazo" },
      baseRevision: 1,
    },
    {
      title: "Plazo",
      document: { ...document, customRanges: [link] },
      baseRevision: 1,
    },
    { title: " ", document, baseRevision: 1 },
    { title: "Plazo", document },
  ])
    expect((await revision(value)).status).toBe(400);
  expect(saveRevision).not.toHaveBeenCalled();
});
it("uses the session owner and the normalized preferences on successful writes", async () => {
  const value = { enabled: true, notes: "cm" };
  const result = await api.request("/api/memory", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ ...value, notes: "  cm  " }),
  });
  expect(await result.json()).toEqual(value);
  expect(savePreferences).toHaveBeenCalledWith(userId, value);
});
it("loads a conversation only after ownership is confirmed", async () => {
  const { readThread } = await import("../src/server/store");
  const thread = {
    title: "Nueva conversación",
    summary: "",
    messages: [],
    files: [],
    status: null,
    artifact: null,
    tender: null,
  };
  vi.mocked(readThread).mockResolvedValue(thread);
  const result = await api.request("/api/conversations/thread");
  expect(await result.json()).toEqual(thread);
  expect(authorize).toHaveBeenCalledWith(userId, "thread");
  expect(readThread).toHaveBeenCalledWith("thread");
});

it("limits review corrections to the buyer's own conversation and rejects injected state", async () => {
  const edit = () =>
    api.request("/api/conversations/thread/review", {
      method: "PUT",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ revision: 1, writer: "user", sources: [] }),
    });
  expect((await edit()).status).toBe(403);
  vi.mocked(session).mockResolvedValue({ userId, agent: "kai" });
  vi.mocked(authorize).mockRejectedValueOnce(
    new Problem(404, "Conversación no disponible."),
  );
  expect((await edit()).status).toBe(404);
  expect((await edit()).status).toBe(400);
});

it("requires an owned buyer session and a literal check without identity overrides", async () => {
  const path = "/api/conversations/thread/amount/confirm";
  const send = (body: string) =>
    api.request(path, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body,
    });
  expect((await send("{}")).status).toBe(403);
  vi.mocked(session).mockResolvedValue({ userId, agent: "kai" });
  const input = { amount: 125000000, version: crypto.randomUUID() };
  for (const value of [
    input,
    { ...input, confirmed: false },
    { ...input, confirmed: true, userId: "other" },
  ])
    expect((await send(JSON.stringify(value))).status).toBe(400);
  vi.mocked(authorize).mockRejectedValue(
    new Problem(404, "Conversación no disponible."),
  );
  expect(
    (await send(JSON.stringify({ ...input, confirmed: true }))).status,
  ).toBe(404);
});

it("limits technical review to the buyer's own conversation and trusted origin", async () => {
  const url = "/api/conversations/thread/technical";
  expect((await api.request(url)).status).toBe(403);
  const put = {
    method: "PUT",
    headers: { origin, "content-type": "application/json" },
    body: "{}",
  };
  expect((await api.request(url, put)).status).toBe(403);
  vi.mocked(session).mockResolvedValue({ userId, agent: "kai" });
  expect(
    (
      await api.request(url, {
        ...put,
        headers: { origin: "https://other.invalid" },
      })
    ).status,
  ).toBe(403);
  expect((await api.request(url, put)).status).toBe(400);
  vi.mocked(authorize).mockRejectedValue(
    new Problem(404, "Conversación no disponible."),
  );
  expect((await api.request(url)).status).toBe(404);
  expect((await api.request(url, put)).status).toBe(404);
});

it("limits quantity corrections to the owning buyer and rejects injected state", async () => {
  const update = () =>
    api.request("/api/conversations/thread/quantity", {
      method: "PUT",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ row: {}, quantity: -1, ownerId: userId }),
    });
  expect((await update()).status).toBe(403);
  vi.mocked(session).mockResolvedValue({ userId, agent: "kai" });
  vi.mocked(authorize).mockRejectedValueOnce(
    new Problem(404, "Conversación no disponible."),
  );
  expect((await update()).status).toBe(404);
  expect((await update()).status).toBe(400);
});

it("only exports bases for an authenticated buyer owning the conversation", async () => {
  const download = () => api.request("/api/conversations/thread/bases.docx");
  vi.mocked(session).mockRejectedValueOnce(new Problem(401, "Inicia sesión."));
  expect((await download()).status).toBe(401);
  expect((await download()).status).toBe(403);
  vi.mocked(session).mockResolvedValue({ userId, agent: "kai" });
  vi.mocked(authorize).mockRejectedValueOnce(
    new Problem(404, "Conversación no disponible."),
  );
  expect((await download()).status).toBe(404);
  expect(authorize).toHaveBeenCalledWith(userId, "thread");
});
