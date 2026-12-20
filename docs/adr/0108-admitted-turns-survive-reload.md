# Admitted chat turns survive a page reload

_Accepted 2026-12-19. Supersedes the disconnect behavior of [0007](0007-hono-api-inside-nextjs.md) after [admission](0004-delivery-and-drafts.md)._

Reloading a conversation closes the browser's event stream. Previously that also interrupted KAI or Bob, even after PostgreSQL had accepted the message and the model had started processing the attachment.

Once the server admits a turn, the [original deadline](0009-limits-per-profile.md) governs its lifetime. Disconnecting stops delivery to that browser. The server continues the same execution, checks the session before saving the reply and records the outcome once. Closing the tab can therefore still incur the cost of the remaining work.

When the owner reopens a conversation with a running turn, the page shows activity and keeps the composer locked. It reads the conversation until the turn ends, then displays the saved result or reports failure. It never resubmits the message or uploads the attachment again.

[PostgreSQL remains the only history](0002-one-durable-history.md). The page does not replay partial text. A server restart can still interrupt execution, and a turn that misses its deadline expires.
