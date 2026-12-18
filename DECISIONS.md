# Initial architecture decisions

Accepted for the standalone scaffold. Record changes in new decisions.

## 001 · Identity and access

Better Auth owns credentials, sessions and account tables in PostgreSQL. A conversation belongs to the user, so changing devices or signing out preserves ownership. Private application endpoints derive the viewer from the server session. The public entry page remains independent of the profile.

## 002 · One durable history

PostgreSQL holds messages, execution status, attachment pages and immutable draft revisions. Drizzle migrations create the schema. Agent state lasts for one request. Rebuilding a bounded context from completed turns avoids maintaining a second history in a checkpoint store. A crashed turn can expire but cannot resume halfway through.

## 003 · Profile boundary

Deep Agents runs behind a server adapter. A static profile supplies instructions and typed tools. A per-turn allowlist constrains model requests and tool dispatch. The test model and the live adapter share the application boundary. Adding a read-only capability requires no UI migration. External writes need a separate authorization and retry design.

## 004 · Delivery and drafts

A POST streams events while the server stages text. The final transaction verifies the active run and expected draft version. One active run per conversation and a unique request ID prevent duplicate admission. A provider timeout can still have a cost. Files retain page text only, so downloads reproduce draft text rather than original page formatting.
