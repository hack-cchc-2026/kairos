# Label failed AI events with the operation that failed

2026-12-20. [#171](https://github.com/kairos-engineering/bob-platform/issues/171). Extends [0006](0006-posthog-traces-for-agent-turns.md) and [0106](0106-attachment-error-codes.md).

PostHog showed “Unknown error” for failed tools and their enclosing delegations. Operators had to open each trace to identify the failed step.

Set `$ai_error` on failed events only. A tool or delegation uses the actor and the registered step name, for example `history-analyst.readStatedFacts`. A generation uses `<actor>.model`. The root uses the controlled attachment code when available, otherwise the turn name. Each label describes its own event because a turn can recover from a failed step.

Keep exception text, arguments and results out of telemetry. Preserve the separate `error_code` field and the single turn log from [0045](0045-posthog-server-logs.md).
