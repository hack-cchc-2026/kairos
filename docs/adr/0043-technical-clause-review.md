# Review existing technical clauses in the buyer's draft

_Accepted 2026-12-19. Extends [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and [0032](0032-history-of-tender-and-offer-writes.md). Uses the source precedence in proposal [0028](0028-bases-drafted-by-subject.md)._

A replacement of the complete Bases cannot distinguish a correction from an old suggestion. A separate document in the conversation would give the Licitación two current versions. Keep the operative wording in the existing technical clause of the same Licitación.

The buyer opens one clause at a time. A client-only Univer Docs instance reads the wording and returns text with paragraph breaks. The schema holds text, so formatting, embedded objects and editor state are outside the contract. The editor requires neither a remote document store nor a collaboration server. Keep the original Origen and the previous tender intact. Show historical clauses separately. A file reference requires the attachment in the same conversation and a matching quote on the specified page. A Requerimiento can supply its own text without a page.

KAI delegates an explicit proposal for an existing clause to the bases-writer. Its tool receives the revision and clause ID. The engine supplies the account, Turno and writer. An open proposal is private and leaves the operative text unchanged. A person may save an edit, reject while editing, or accept the stored suggestion. Acceptance cannot silently replace unsaved edits. The server refuses duplicate open proposals and a previously rejected wording for that clause. A paraphrase still needs a human decision. A Pendiente and a reference to a structured value stay under their existing rules.

## Persistence and rollout

On each tender update PostgreSQL advances the revision under the row lock, including writes through other stores. Existing rows start at zero. A technical save checks the buyer, owner, conversation, draft status and supplied revision in the transaction. The write appends the full validated document, schema version, prior wording, proposal, action, account and writer to kai.technical_history. A tool change also references its Turno. A trigger prevents changes and deletion. Restrictive foreign keys preserve attribution for the life of the tender. Refused writes commit nothing. Once review starts, both general write paths refuse wholesale replacement of Bases.

This delivers the technical review portion of [0032](0032-history-of-tender-and-offer-writes.md) on the current account-owned schema. The technical log contains only review revisions, so gaps reflect other writes. It does not backfill unknown authors or implement the general Historial, organization migration or Oferta changes. Keep these records when integrating the general history. No review metadata enters the public tender. The publication rules and closed-record trigger remain in force.

[Migration 0009](../../drizzle/0009_technical_history.sql) is additive. Apply it before deploying the application. The previous application does not enforce the review guard, so suspend editing reviewed Bases during a rollback. Keep the history and revision column.
