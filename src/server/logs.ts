import { createMiddleware } from "hono/factory";
import { routePath } from "hono/route";
import type { PostHog } from "posthog-node";
import { configuredClient } from "./posthog";
import type { RunTrace } from "./trace";

type Logger = Pick<PostHog, "captureLog">;
type Turn = ReturnType<RunTrace["events"]>[0]["properties"];

function level(status: number) {
  if (status >= 500) return "error";
  if (status >= 400) return "warn";
  return "info";
}

export function requestLogs(client: () => Logger | null = configuredClient) {
  return createMiddleware(async (c, next) => {
    const start = performance.now();
    await next();
    // A successful SSE handshake does not tell us whether the turn succeeded.
    if (c.res.headers.get("content-type")?.startsWith("text/event-stream"))
      return;
    try {
      client()?.captureLog({
        body: "http_request",
        level: level(c.res.status),
        attributes: {
          "http.request.method": c.req.method,
          "http.route": routePath(c, -1),
          "http.response.status_code": c.res.status,
          duration_ms: Math.round(performance.now() - start),
        },
      });
    } catch {
      console.warn("PostHog request log capture failed");
    }
  });
}

export function logTurn(client: Logger, turn: Turn) {
  try {
    client.captureLog({
      body: "agent_turn",
      level: turn.$ai_is_error ? "error" : "info",
      attributes: {
        run_id: turn.$ai_trace_id,
        actor: turn.actor,
        duration_ms: Math.round(turn.$ai_latency * 1000),
        success: !turn.$ai_is_error,
        ...(turn.error_code ? { error_code: turn.error_code } : {}),
      },
    });
  } catch {
    console.warn("PostHog turn log capture failed");
  }
}
