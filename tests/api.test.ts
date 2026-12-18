import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../src/server/api";
import { Problem } from "../src/server/files";
import { session, authorize } from "../src/server/access";
import { preferences, savePreferences } from "../src/server/memory-store";
import { start } from "../src/server/turn";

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
}));
const origin = "http://localhost:3010";
const userId = "owner";
const path = "/api/conversations/thread/turns";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.mocked(session).mockResolvedValue(userId);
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
  expect(start).toHaveBeenCalledWith(req, "thread", userId);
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
it("accepts the previous editor's JSON text after authorizing the conversation", async () => {
  const response = await api.request(
    "/api/conversations/thread/artifacts/doc/revisions",
    {
      method: "POST",
      headers: { origin },
      body: JSON.stringify({ title: "Title", body: "Test", baseRevision: 1 }),
    },
  );
  expect(response.status).toBe(201);
  expect(authorize).toHaveBeenCalledWith(userId, "thread");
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
    summary: "",
    messages: [],
    files: [],
    status: null,
    artifact: null,
  };
  vi.mocked(readThread).mockResolvedValue(thread);
  const result = await api.request("/api/conversations/thread");
  expect(await result.json()).toEqual(thread);
  expect(authorize).toHaveBeenCalledWith(userId, "thread");
  expect(readThread).toHaveBeenCalledWith("thread");
});
