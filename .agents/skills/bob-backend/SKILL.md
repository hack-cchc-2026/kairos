---
name: bob-backend
description: Implement or review Bob Platform HTTP routes and agent tools that invoke domain operations, including validation, transactions and retries.
---

# Share the operation across entry points

Keep Hono in the Next.js Node.js process and Better Auth on its own route per [ADR 0007](../../../docs/adr/0007-hono-api-inside-nextjs.md). Preserve the typed contract between the [router](../../../src/server/api.ts) and the [client](../../../src/app/chat/network.ts).

1. At the entry point, validate the request or tool input with Zod. Use shared schemas for browser contracts. Apply the [access policy](../bob-security/SKILL.md). Pass the original multipart request through once. After [admission](../../../docs/adr/0108-admitted-turns-survive-reload.md), a browser disconnect closes SSE while the turn keeps its original deadline.
2. Route HTTP and tool calls for the same operation through one use case. Supply the authenticated actor from trusted context. Coordinate permissions, loading, decisions and writes there. Keep HTTP status codes and tool response formatting at their respective edges.
3. Keep decisions pure. For example, check publication conditions in [tender rules](../../../src/tenders/rules.ts) and validate conformity with the published format in [offer rules](../../../src/offers/rules.ts). Pass plain data and return the decision.
4. Use [stores](../bob-database/SKILL.md) for persistence. Protect decisions that depend on mutable state with a transaction or a conditional write. Test the same forbidden operation through each exposed entry point.

Preserve [turn admission and draft version checks](../../../docs/adr/0004-delivery-and-drafts.md). A retry with the same request ID must not trigger another paid call. A timeout can leave a charge uncertain. Require an authorization and retry design before adding external writes.
