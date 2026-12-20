# PostHog logs for API responses and agent turns

_Accepted 2026-12-19. Extends [0006](0006-posthog-traces-for-agent-turns.md) and [0007](0007-hono-api-inside-nextjs.md)._

AI traces start after admission. They miss rejected requests and the other Hono routes. An HTTP status alone also misses a turn that fails after streaming starts.

Follow [PostHog's logging guidance](https://posthog.com/docs/logs/best-practices) and emit one structured summary per operation. The shared Node client sends OTLP logs to the configured project. No additional credentials are needed. With either setting absent, logs and traces stay off.

- Hono reports method, registered route pattern, status and elapsed milliseconds in `http_request`. Client errors are warnings and server errors are errors. Better Auth stays outside this router.
- For an event stream, use the existing trace completion callback to emit `agent_turn` once with the run ID, agent, elapsed milliseconds and final outcome. Only failures use ERROR. A duplicate submission returns a regular HTTP response and creates no new turn log.
- Both records use fixed names and scalar fields. Keep raw paths, query strings, headers, bodies, exception text and user identifiers out of telemetry. The run ID links to the AI trace without tracking a person or session.

The SDK buffers HTTP logs. A turn flushes the client after the response. Logging failures must leave the API response and trace capture intact. A process exit can lose buffered records. Review volume before sampling successful requests and retain failures when sampling.
