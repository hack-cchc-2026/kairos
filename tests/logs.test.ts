import { gunzipSync } from "node:zlib";
import { Hono } from "hono";
import { expect, it, vi } from "vitest";
import { api } from "../src/server/api";
import { configuredClient } from "../src/server/posthog";
import { requestLogs } from "../src/server/logs";
import { publishTrace, RunTrace } from "../src/server/trace";

it.each([
  [200, "info"],
  [403, "warn"],
  [500, "error"],
] as const)("reports one safe summary for HTTP %i", async (status, level) => {
  const captureLog = vi.fn();
  const app = new Hono().basePath("/api");
  app.use(requestLogs(() => ({ captureLog })));
  app.onError((_, c) => c.text("private response", 500));
  app.post("/conversations/:id", (c) => {
    if (status === 500) throw new Error("private exception");
    return c.text("private response", status);
  });
  const response = await app.request(
    "/api/conversations/private?token=private",
    {
      method: "POST",
      headers: { authorization: "Bearer private" },
      body: "private body",
    },
  );
  expect(response.status).toBe(status);
  expect(await response.text()).toBe("private response");
  expect(captureLog).toHaveBeenCalledExactlyOnceWith({
    body: "http_request",
    level,
    attributes: {
      "http.request.method": "POST",
      "http.route": "/api/conversations/:id",
      "http.response.status_code": status,
      duration_ms: expect.any(Number),
    },
  });
});

it("keeps unknown paths private and leaves streamed outcomes to the turn", async () => {
  const captureLog = vi.fn();
  const app = new Hono();
  app.use(requestLogs(() => ({ captureLog })));
  app.get("/stream", (c) =>
    c.body("private", 200, {
      "Content-Type": "text/event-stream; charset=utf-8",
    }),
  );
  expect((await app.request("/private")).status).toBe(404);
  expect(await (await app.request("/stream")).text()).toBe("private");
  expect(captureLog).toHaveBeenCalledOnce();
  expect(JSON.stringify(captureLog.mock.calls)).not.toContain("private");
});

it("preserves the response when logging fails", async () => {
  const app = new Hono();
  app.use(
    requestLogs(() => {
      throw new Error("private");
    }),
  );
  app.get("/", (c) => c.text("ok"));
  expect(await (await app.request("/")).text()).toBe("ok");
});

it.each([
  [true, "info"],
  [false, "error"],
] as const)(
  "reports the final turn outcome (%s) with its AI trace ID",
  async (success, level) => {
    let now = 0;
    const trace = new RunTrace("run-id", "bob", "demo", () => now);
    now = 45;
    const sink = { captureAi: vi.fn(), captureLog: vi.fn(), flush: vi.fn() };
    await publishTrace(trace, success, sink);
    expect(sink.captureLog).toHaveBeenCalledExactlyOnceWith({
      body: "agent_turn",
      level,
      attributes: { run_id: trace.id, actor: "bob", duration_ms: 45, success },
    });
    expect(sink.flush).toHaveBeenCalledOnce();
  },
);

it("delivers AI traces even if log capture fails", async () => {
  const sink = {
    captureAi: vi.fn(),
    captureLog: vi.fn(() => {
      throw new Error("private");
    }),
    flush: vi.fn(),
  };
  await publishTrace(new RunTrace("run-id", "kai", "demo"), true, sink);
  expect(sink.captureLog).toHaveBeenCalledOnce();
  expect(sink.captureAi).toHaveBeenCalledOnce();
  expect(sink.flush).toHaveBeenCalledOnce();
});

it("sends the registered API route and service to the regional OTLP endpoint only when configured", async () => {
  try {
    vi.stubEnv("POSTHOG_PROJECT_TOKEN", "");
    vi.stubEnv("POSTHOG_REGION", "us");
    expect(configuredClient()).toBeNull();
    await publishTrace(new RunTrace("run", "kai", "demo"), true);
    vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_local_test");
    vi.stubEnv("POSTHOG_REGION", "invalid");
    expect(configuredClient()).toBeNull();
    vi.stubEnv("POSTHOG_REGION", "us");
    const client = configuredClient();
    if (!client) throw new Error("Expected PostHog to be enabled");
    const payloads: string[] = [];
    const transport = vi
      .spyOn(client, "fetch")
      .mockImplementation(async (_url, { body }) => {
        payloads.push(
          body instanceof Uint8Array
            ? gunzipSync(body).toString()
            : String(body),
        );
        return new Response("{}");
      });
    const response = await api.request(
      "/api/conversations/private/turns?key=private",
    );
    expect(response.status).toBe(405);
    await client.flush();
    expect(transport).toHaveBeenCalledExactlyOnceWith(
      "https://us.i.posthog.com/i/v1/logs?token=phc_local_test",
      expect.anything(),
    );
    const payload = payloads.join("");
    expect(payload).toContain("bob-platform");
    expect(payload).toContain("deployment.environment.name");
    expect(payload).toContain("service.version");
    expect(payload).toContain("/api/conversations/:id/turns");
    expect(payload).not.toContain("private");
    await client.shutdown();
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  }
});

it("relates a safe OCR diagnostic to the failed trace and its single turn log", async () => {
  const trace = new RunTrace("scan-run", "kai", "demo");
  trace.errorCode = "OCR_PARSE_HTTP_429";
  const sink = { captureAi: vi.fn(), captureLog: vi.fn(), flush: vi.fn() };
  await publishTrace(trace, false, sink);
  expect(sink.captureLog).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      attributes: expect.objectContaining({
        error_code: "OCR_PARSE_HTTP_429",
        run_id: "scan-run",
      }),
    }),
  );
  expect(sink.captureAi).toHaveBeenCalledWith(
    expect.objectContaining({
      properties: expect.objectContaining({
        error_code: "OCR_PARSE_HTTP_429",
        $ai_error: "OCR_PARSE_HTTP_429",
      }),
    }),
  );
});
