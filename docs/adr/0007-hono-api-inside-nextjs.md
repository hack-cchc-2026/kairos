# Hono API inside Next.js

_Accepted 2026-12-18. Extends [0001](0001-identity-and-access.md) and [0004](0004-delivery-and-drafts.md)._

Conversations, memory, turns and draft revisions are served by a Hono router mounted inside Next.js on the Node.js runtime. The chat infers routes and JSON contracts from the router. Better Auth keeps its own Next.js route, and the server still checks the session, the origin of every write and the ownership of the conversation.

We want one process and one deployment. Attachments arrive as FormData and the reply streams over SSE. Hono hands the original request to the agent, which preserves cancellation and avoids reading the body twice.

## Considered options

Fastify as a separate backend. Reconsider it if the backend has to deploy and scale apart from the web app.
