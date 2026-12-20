# Identify failed reads with safe stage codes

2026-12-19. [#95](https://github.com/kairos-engineering/bob-platform/issues/95). Extends [0006](0006-posthog-traces-for-agent-turns.md), [0037](0037-kai-scan-ingestion.md), [0045](0045-posthog-server-logs.md) and [0105](0105-private-attachment-originals.md).

A turn can fail after its HTTP stream opens successfully. A generic interrupted status loses the distinction between an upload rejection, an unreadable page and a failed save.

Use the [attachment code list](../../README.md#diagnose-a-failed-scan) in the chat message and the structured failure. Distinguish upload and parsing, preserve provider HTTP status as digits, and classify transport, response validation, content, cancellation and storage failures separately. Send only controlled codes to the run, turn trace and turn log. Never include provider answers, filenames, credentials, URLs or document text in diagnostics.

Pre-admission failures have no run and use the HTTP error body. A failed turn carries the code in its stream event, even on an HTTP 200. Existing generic failures stay generic when their cause is unknown. These codes trigger no retries and do not change the scan reservation.
