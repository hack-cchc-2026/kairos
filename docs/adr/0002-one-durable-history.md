# One durable history

_Accepted 2026-12-18 for the standalone scaffold._

PostgreSQL holds messages, execution status, attachment pages and immutable draft revisions. Drizzle migrations create the schema. Agent state lasts for one request. Rebuilding a bounded context from completed turns avoids maintaining a second history in a checkpoint store. A crashed turn can expire but cannot resume halfway through.
