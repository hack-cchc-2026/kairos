# Let the agent check a previous citation again

2026-12-20. [#124](https://github.com/kairos-engineering/bob-platform/issues/124). Extends [0005](0005-conversation-summaries-and-opt-in-account-notes.md) and [0107](0107-one-conversation-for-speech-and-text.md).

A one-sentence question about a PDF can follow a revision to a Borrador. The previous answer mentioned the fact, but the model saw only the words of that answer and had to rediscover the passage.

Within the existing 16 completed messages, select the most recent assistant reply with citations. Check the first eight excerpts against the file pages currently available to this conversation. The 500-character limit on a citation bounds the additional quoted text at 4,000 characters. Send only the attachment ID, page and quote of matches. An intervening edit without citations leaves the last cited reply available. Older citations remain in history and the agent can read or search the files.

Treat these excerpts as untrusted material. Ask the agent to call `cite` again for the relevant evidence, including on short spoken answers. The server verifies each new reference before saving it. Never attach old citations automatically or spend an extra model call to repair an answer. A model can still omit a citation. Check this separately in live evaluations.
