# Format assistant messages in the conversation

[Issue #94](https://github.com/kairos-engineering/bob-platform/issues/94) affects the shared conversation in [ADR 0049](0049-workspace-document-tabs.md). A person reading a comparison saw pipes and dashes where the agent had written a table.

Render Markdown in the conversation as each reply arrives and when the person reopens it. Both paths use the same renderer after applying the [demo label rule](0103-chat-authors.md). A wide table scrolls inside the message so the composer stays on screen. Keep the person's own text literal.

The stored message remains plain text. Treat the agent's output as untrusted. Keep raw HTML inert and prevent embedded images from contacting external servers. The source buttons and the warning for an unverified quote still follow [ADR 0071](0071-cite-reports-whether-the-quote-is-on-its-page.md).
