# Attachment pages searched with PostgreSQL full-text search

_Accepted 2026-12-19. Extends [0002](0002-one-durable-history.md) and [0009](0009-limits-per-profile.md)._

Both agents accept PDFs of up to 200 pages, so reading page by page no longer finds a clause within a turn. Each attachment page is now a row in `attachment_pages` with a generated `tsvector` in the Spanish configuration and a GIN index. The `searchPages` tool returns the five best pages of the conversation's attachments with an exact excerpt that the agent can cite. Pages that contain every searched word come first. When none does, any of the words counts, ranked by relevance. The migration moved the existing page text out of `attachments.pages`.

## Considered options

- Embeddings in a vector store. Rejected for now: a clause is found by its wording, and a second store would need its own deployment and sync.
- Searching the page text in memory during the turn. Rejected because the text already lives in PostgreSQL and the issue asks for the search there.

## Consequences

The Spanish stemmer matches inflections such as «garantía» and «garantías», not synonyms. Text extracted without accents does not match accented queries.
