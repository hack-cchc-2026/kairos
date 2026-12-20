# Conversation summaries and opt-in account notes

_Accepted 2026-12-18. Extends [0002](0002-one-durable-history.md)._

This extends decision 002. Keep PostgreSQL as the only durable history. At the start of a turn, compute the boundary of the most recent 16 completed messages. Fold earlier completed messages into a conversation-local extractive summary and advance its position together. Preserve the opening exchange and drop intermediate pairs when the summary reaches 4,000 characters. This bounds the additional context without paying for a separate summarizer. Excerpts can miss important details in the middle of a message.

Only an authenticated user can write account preferences. Resolve the account from the session for edits and from the authorized conversation owner for model context. The model cannot promote text from chats or attachments into account notes. Opting out keeps the text stored and omits it from subsequent model inputs. Clearing and saving deletes the row. Historical replies and files remain independent of this setting.
