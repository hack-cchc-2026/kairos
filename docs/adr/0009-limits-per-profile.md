# Limits per profile

_Accepted 2026-12-18. Extends [0003](0003-profile-boundary.md), [0004](0004-delivery-and-drafts.md) and [0007](0007-hono-api-inside-nextjs.md)._

Each profile defines its upload, reading and execution limits on the server. Omitted values keep the platform defaults. The configuration is validated at startup, and the chat receives only the message and attachment limits. A request cannot raise its own budget.

The deadline runs from admission. PostgreSQL stores the expiry time and the agent works with the time that remains, so loading context counts against the budget. Output token limits apply per model call. The tool limit is shared between reads, citations and draft writes.

## Consequences

Raising the number of admitted pages does not guarantee that the agent reads all of them within a turn.
