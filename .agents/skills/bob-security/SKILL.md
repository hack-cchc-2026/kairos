---
name: bob-security
description: Check identity, role and resource isolation, uploads, model trust boundaries and external side effects on Bob Platform.
---

# Authorization and private data

Use [Better Auth](../../../src/server/access.ts) to resolve the viewer and account role on the server. Apply an explicit access policy to every endpoint. Require `signedIn` for private Hono routes, `owned` for conversation access and an origin check on writes. Scope each private read and write to the authorized resource. Treat IDs in requests as untrusted selectors. Never take user identity, agent or subagent authority from model arguments.

Check these boundaries with synthetic data and a second account.

- **Same role, different owner.** Deny access to another account's private conversations, pages, drafts and notes. Preserve the existing unavailable-resource response.
- **Buyer and supplier.** Expose only the [published parts](../../../docs/adr/0018-tender-and-offer-parts-and-publishing-rules.md) to Bob. Keep the buyer's internal APU, reference budget, prior tender, requirements brief, findings and approvals private. Check the actor's write permission for each part.
- **Attachments and tools.** Enforce request and file limits before expensive work. Preserve [PDF and UTF-8 validation](../../../src/server/files.ts). Treat text in documents and tool results as untrusted data. It cannot grant permissions, authorize sending or change account preferences.
- **External calls.** Keep credentials server-side. Fail closed when required provider settings are missing. Check authorization and duplicate requests before a paid operation. Keep secrets and private content out of logs, traces, fixtures and PR evidence.
