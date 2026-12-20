# Each Licitación and Oferta write is kept in its Historial

_Accepted 2026-12-19. Extends [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and [0024](0024-offer-priced-from-sealed-quotes-and-sent-by-the-person.md). Replaces the part of [0023](0023-offer-writes-build-on-the-stored-revision.md) that uses the instant of `updated_at` as the revision._

`kai.tenders` and `bob.offers` hold only the current state of each document. Nothing records who replaced a part, from which Turno, or who confirmed a Partida's price and when.

**Two history tables.** `kai.tender_history` and `bob.offer_history` keep the Historial of each document, in the schema of the agent that owns it, as [0015](0015-one-postgresql-schema-per-agent.md) asks. A row holds:

- its id and the document it belongs to;
- `revision`, an integer that counts the document's writes from 1, with no gaps;
- `schema_version`, the status and `data`: the whole document as the write left it, including the rows that [0031](0031-items-criteria-and-prices-in-tables.md) keeps in tables;
- the part the write replaced, or `publish` or `submit`, with the names of the permission table in `src/shared/writers.ts`;
- the account responsible for the write, a member of the organization that owns the document under [0030](0030-organizations-own-tenders-and-offers.md);
- the writer the engine sets, never the written value, as 0018 asks: `user`, a subagent, or `kai` when KAI publishes;
- `run_id`, the Turno that wrote it, null when the person saves from the form;
- the date the write committed.

**Every write leaves a row.** Each write that commits inserts its row in the same transaction. Publishing a Licitación and sending an Oferta do too. A refused or aborted write commits nothing and leaves no row. A new document starts at revision 0 with no row, and its first write is revision 1.

**Rows are immutable.** A trigger on each history table rejects every update and delete, as 0018's trigger does for a published Licitación and a submitted Oferta.

**A revision counter.** `kai.tenders` and `bob.offers` carry `revision`, the number of the last row in their Historial. The store increments it under the row lock that 0023 already takes, and a unique key on document and revision rejects a second row with the same number. The `revision` of the Oferta view and the `baseRevision` of the save and of the send become that integer instead of the ISO instant of `updated_at`. No save of a Licitación names a base revision yet. `updated_at` stays the time of the last write.

This replaces 0023's revision. 0023 rejected a counter "for now" because `updated_at` changed on every write and the lock serialized writes. The Historial needs a key per document that is ordered, that two writes never share, and whose gaps show a missing row. A timestamp gives only the first.

**The price confirmation lives in the Historial.** Under 0024 a Partida's unit price stays a Pendiente until the person confirms it or types another, and the `priceItems` tool of the `offer-estimator` writes only the Pendiente. The `user` row in which a Partida's unit price changes from a Pendiente or another amount to a number says who confirmed that price and when. No table of confirmations repeats it.

**Name.** The concept is «Historial». «Revisión» stays reserved for the adversarial review of [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md), and «Versión» already names a saved copy of a Borrador. The `revision` column keeps its name as a counter, because the API already exposes `baseRevision` and `artifacts.revision` counts the Versiones of a Borrador the same way.

**Scope.** Restoring an earlier revision is out of scope. The first delivery has no Historial screen. Its readers are the `baseRevision` check, the check of whether 0033's review still matches the document, and audits run as SQL queries.

**Retention.** The Historial lives as long as its document and is never deleted. Its rows reference the document and the account with `on delete restrict`, like the owner in 0018. Nothing deletes a Licitación or an Oferta today.

## Considered options

- Keep only the current state, as before. Rejected because nobody can tell who changed what.
- A log of changes per field. Rejected because rebuilding a revision means replaying every change, and writes already replace whole parts.
- An `offer_confirmations` table. Rejected because it repeats what the `user` row of the Historial already says.
- Reusing `artifacts`. Rejected because its rows are free-text Versiones of a conversation's Borrador, with no part, status or schema version.

## Consequences

Storage grows by one full document per write. A Turno that fills the Anexos, the technical sections and the prices adds one row per tool write.

The engine has to pass the Turno to the store. `ToolContext` carries the signal, the caller, the conversation and the paid calls, not the run.

The Oferta tab sends `baseRevision` as an integer instead of an ISO string. The implementation records that API change in the changelog.

The migration gives every existing document revision 1: a row with its stored state and schema version, the owner as account and `updated_at` as date. Nothing recorded which part or writer produced that state, so that row has no part, writer or Turno. It is the only kind of row without them.

A history row keeps the schema version it was written with, because the trigger stops a migration from rewriting it. A later format migration rewrites the documents, not their Historial, and adds no revision. The first readers compare revision numbers or query the JSONB. A reader that parses old rows with Zod has to accept every version still stored.

The glossary gains «Historial» with the implementation: the immutable record of every write of a Licitación or an Oferta. «Conversación» ("Historial privado de mensajes") and «Actividad» ("No queda en el historial") use the word for messages and need rewording then. «Revisión» enters with 0033 as the adversarial review. «Versión» stays the copy of a Borrador.
