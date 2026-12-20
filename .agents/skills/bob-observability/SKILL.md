---
name: bob-observability
description: Instrument or review server logs, PostHog traces, model usage, spend accounting and telemetry privacy in Bob Platform.
---

# PostHog logs and traces

Follow [PostHog’s logging practices](https://posthog.com/docs/logs/best-practices) within the privacy limits of [ADR 0006](../../../docs/adr/0006-posthog-traces-for-agent-turns.md) and [ADR 0045](../../../docs/adr/0045-posthog-server-logs.md).

## Log the outcome once

Use the [shared Node client](../../../src/server/posthog.ts) and [server logger](../../../src/server/logs.ts). Let the SDK batch writes. Keep log names fixed and put variable values in explicitly selected scalar fields. Preserve field names, types and units when extending the schema.

- **Hono responses** already produce `http_request` with method, registered route pattern, status and `duration_ms`. Use INFO for normal responses, WARN for 4xx and ERROR for 5xx. Rejected requests and duplicate submissions belong here.
- **Streamed turns** can fail after HTTP 200. Emit only `agent_turn` at completion with `run_id`, `actor`, `duration_ms` and `success`. Use INFO on success and ERROR on failure. Keep step detail in the trace.
- If volume warrants sampling, measure it first and retain failures.

## Trace a turn

Use [RunTrace](../../../src/server/trace.ts) for one root trace per admitted run. Match the log’s `run_id` to the trace’s `$ai_trace_id`. Record the actor, timing, outcome and available token usage. Nest each subagent’s generations and tool spans under its delegation.

## Protect private data and availability

- Keep person profiles disabled. Omit account, session and conversation IDs, raw URLs, headers, bodies, credentials and exception text. Keep prompts, messages, memory, documents, tool arguments and results, and replies out of both logs and traces.
- Missing configuration or delivery failures must leave responses and turns usable. A log failure must preserve trace capture. Use persisted usage and cost for [spending checks](../../../src/server/live.ts) because telemetry can be lost.

## Verify changes

Run `npm test -- tests/logs.test.ts tests/observability.test.ts`. Use synthetic inputs and an injected sink to check severity, redaction, nesting and failure isolation. Include a failed stream and check that it produces one final log. For [live verification](../../../README.md#server-logs), find the same run ID in PostHog Logs and AI observability. Report local payload checks and confirmed remote delivery separately.
