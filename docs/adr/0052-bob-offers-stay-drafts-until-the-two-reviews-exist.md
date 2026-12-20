# Bob's Ofertas stay drafts until the two reviews exist

_Proposed 2026-12-19. Applies the sending rule of [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md) to the demo of [0046](0046-bob-demo-prepares-by-area-before-the-adversarial-review.md), which is still proposed. Amends the sending paragraph of 0046 only. Keeps [0024](0024-offer-priced-from-sealed-quotes-and-sent-by-the-person.md): only the person sends._

0033 is accepted and requires both adversarial reviews current at the revision being sent. 0046 proposed sending under 0024 until the reviews land. That exception was never approved, and the send route stayed open: a complete Oferta with confirmed prices could be sent from the workspace or by calling `POST /api/conversations/:id/offer/submit` directly. The demo of [#66] ends at the editable draft.

**Sending is closed until the reviews exist.** «Para enviar» lists, after everything the Oferta still lacks, the two missing reviews: `buyerReview` («Revisión adversarial del comité evaluador») and `bidderReview` («Revisión adversarial de la empresa»). The send check of the server and the list the workspace shows come from the same function, so the button stays disabled and a direct call gets 422 with both paths. No writer, the person included, can send. Bob, the analysts and the reviewers are not built or changed here.

**What a buyer received stays testable.** A Oferta sent before this decision keeps its state, and the buyer still reads it with the projection of 0024. Tests of that projection start from an Oferta stored as sent, never from the send route.

## Considered options

- Approve the exception of 0046 and keep sending under 0024. Rejected because 0033 is accepted and the exception was not.
- Hide the button and leave the route open. Rejected because the server is the one that enforces the rules.
- Build the two reviewers now. Rejected because the demo ends at the draft and the reviewers need their own format change, tools and tests.

## Consequences

The person prepares, edits and confirms prices as before, and cannot send. Once the reviews exist, the format change that adds them replaces the two fixed issues with the check of 0033: both reviews current at the revision and every admissibility Hallazgo acknowledged.

## Reproduce

Run `npm test -- tests/offer-format.test.ts tests/offer-view.test.ts`, `npm run test:postgres -- tests/procurement.postgres.test.ts tests/bob-writer.postgres.test.ts tests/received-offers.postgres.test.ts`, and `npm run e2e -- e2e/bob.spec.ts e2e/received.spec.ts` against the demo.

[#66]: https://github.com/kairos-engineering/bob-platform/issues/66
