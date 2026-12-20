# The offer-writer fills the Anexos by Ficha path, and the person writes the rest

_Accepted 2026-12-19. Extends [0014](0014-one-subagent-per-responsibility.md), [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and [0020](0020-each-offer-has-its-own-conversation.md)._

The `offer-writer` never writes a value into an Anexo. For each published field it sends one of three fills: for a single field, an identity fact of the Ficha de empresa such as `identity.rut`; for a table, one row per item of a Ficha list with the item key for each published column; or a Pendiente with its reason. Code resolves the path. A single field takes nothing else from the Ficha: a price, a term or a declaration stays a Pendiente the person resolves, even when a Ficha value has the published type. A path the Ficha does not hold becomes a Pendiente of the bidder that names the path. A table whose Ficha list has no items is a Pendiente as a whole. A field nobody fills stays absent, so sending reports it as missing. A complete value already in the Anexo stays, so filling again does not undo what the person corrected; a Pendiente or an empty table gives way to a new fill. A fill for a field the tender does not publish is reported back and not stored.

The technical offer is prose, so the writer drafts each section by its published id, or leaves it pending with a reason. The writer also records the doubts the tender leaves; it does not send them to the buyer.

The person resolves what the Ficha cannot hold, such as the start date or the acceptance of the bases, in the Oferta tab. `PUT /api/conversations/:id/offer` writes one part as `user`, through the same published format check and permission table as every writer. The tab names what blocks sending with the same check the send runs, by the published titles and labels.

## Considered options

- Let the writer write values it reads from the Ficha. Rejected because nothing would stop it from writing a value it did not read, and a wrong RUT or amount is what leaves an offer out.
- Let a single field take any Ficha value of its published type. Rejected because the Ficha's amount range would fill «Monto total neto» and whether a machine is owned would answer «Acepta las bases».
- Let Bob take the missing data from the chat and write it. Rejected because the model would relay what the person said into a legal document. The person types it instead.

## Consequences

The Anexos hold only Ficha values, Pendientes and what the person typed. A field whose datum the Ficha lacks stays pending until the person completes the Ficha or the field. Table rows are read-only in the tab; the person corrects them in the Ficha.

The technical prose is the model's draft. Code cannot check that a sentence matches the Ficha, so the person reads each section in the tab before sending, and sending is the person's act. A section the Ficha cannot support should be a Pendiente; the writer's instructions ask for that, and no rule enforces it.
