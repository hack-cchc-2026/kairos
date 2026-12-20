# Oferta writes build on the stored Oferta, and a save names its revision

_Accepted 2026-12-19. Extends [0020](0020-each-offer-has-its-own-conversation.md) and [0022](0022-annexes-filled-by-ficha-path.md)._

Bob's `offer-writer` and the person both write parts of one Oferta, and each write replaces a whole part. A write built from an earlier read erased whatever was saved between that read and the write.

A writer's write is built from the Oferta read under the row lock. `writeOfferPart` takes either a part or a function of the stored Oferta that returns the part, and calls it after the lock. `fillAnnexes` and `writeTechnicalOffer` pass functions, so a correction the person saved while the turn worked is the base the writer builds on.

The person's save names the revision it was made from. The Oferta view carries `revision`, the instant of its last write, and `PUT /api/conversations/:id/offer` takes `{ baseRevision, write }`. A save from an older revision gets a 409 and changes nothing. The tab keeps the typed text after any refused save. While a part has unsaved text the workspace stays on the Oferta tab, as with the Borrador. «Descartar cambios» returns the part to the stored values.

## Considered options

- Last write wins. Rejected because a save from a stale tab would erase what Bob filled after the person opened it, with no sign.
- Send only the fields the person changed. Rejected for now: a change to the same field still needs a rule, and the tab edits a whole part.
- A revision counter column. Rejected for now: `updated_at` already changes on every write, and the lock serializes writes. Two writes in the same millisecond would share a revision. A locked transaction takes longer than that.

## Consequences

A save from a stale tab tells the person to copy the text and reload. Bob's writes never replace a value the person saved during the turn.
