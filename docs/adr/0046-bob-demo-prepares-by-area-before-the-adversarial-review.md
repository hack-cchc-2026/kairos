# Bob's demo prepares the Oferta by area before the adversarial review exists

_Proposed 2026-12-19. Implements the preparation half of [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md) and defers its review half. Keeps the sending rules of [0024](0024-offer-priced-from-sealed-quotes-and-sent-by-the-person.md) until the reviews land. Extends [0020](0020-each-offer-has-its-own-conversation.md)._

0033 replaces Bob's three task subagents with one analyst per area and adds two advocates that review the ready Oferta before sending. The demo of [#66] covers the selection, the three viability areas, the recommendation and a basic editable draft. It ends before the formal review and before sending. Shipping all of 0033 at once would hold the areas behind two subagents the demo does not use.

**What lands now.** `legal-analyst`, `financial-analyst` and `technical-analyst` replace `viability-analyst`, `offer-writer` and `offer-estimator`, with the permission table of 0033 minus the two review rows. The Oferta moves to format 3: each area of the Viabilidad is its own part (`legalViability`, `economicViability`, `technicalViability`), and each APU splits into its structure (`apu`, written by `technical-analyst`) and its prices (`economic`, written by `financial-analyst`). Migration `0010_offer_format_v3` moves format 2 drafts and stops if a submitted Oferta in format 2 exists, as 0033 requires. Each price names its Insumo by id and keeps the kind and unit it was set for. A price whose Insumo changed kind or unit stops counting, so the unit price stays uncomputed until Finanzas prices it again. The server computes the recommendation when it reads the Oferta and leaves it absent while an area is missing.

**Choosing starts the evaluation.** Under 0020 choosing a tender opens its conversation. Now the workspace also sends «Evalúa si me conviene participar en esta licitación.» once, as the person's first message, when the Oferta has no area written and the conversation has no messages. Bob's instructions ask for the three delegations in one response, so they run at once on the same Licitación. The preparation starts only when the person asks for it. Bob never chooses the tender.

**The demo mode runs the analysts' tools.** With `AGENT_MODE=demo` Bob's turn calls the same tools each analyst calls in a live turn, as that analyst, so the server applies the same permissions, formats and rules. Legal fills the first Anexo that asks for the company's identity by Ficha path and leaves its other fields, except tables, pending for the person. Técnica drafts the first technical section from the machinery and experience the Ficha accredits, or leaves it pending, and keeps a section already written. Técnica builds one Partida's APU only from a yield the person states, such as «0,02 horas de camión por m2», and asks for it otherwise. Finanzas prices each Insumo with the matching Ficha cost, or leaves it pending, with 15 % gastos generales and 10 % utilidad. The price stays for the person to confirm. Browser tests seed only the published tender and the Ficha, never a result.

**What waits.** `buyer-advocate`, `bidder-advocate`, their reviews, the Etapas and the acknowledgment of admissibility Hallazgos are not built. Until they are, sending follows 0024: only the person sends, every price is confirmed and «Para enviar» reports nothing. The review requirement of 0033 applies once the reviews exist, through the format change they need.

## Considered options

- Ship all of 0033 at once. Rejected because the demo ends before the review and the advocates would hold the area work back.
- Keep the old subagents for the demo. Rejected because 0033 is accepted and the demo shows the work by area.
- Start the evaluation from the server when the tender is chosen. Rejected because the turn would run without a message the person can read, and the chat would show a reply to nothing.

## Consequences

An Oferta sent before the reviews exist has none. The format change that adds them decides how to treat those Ofertas. `GLOSSARY-MAP.md` lists the three analysts. Etapa, Revisión adversarial and Hallazgo enter the glossaries with the reviews.

## Reproduce

Run `npm test -- tests/bob-demo.test.ts`, `npm run test:postgres -- tests/bob-demo.postgres.test.ts tests/offer-format-migration.postgres.test.ts` against an isolated PostgreSQL server, and `npm run e2e -- e2e/bob.spec.ts` against the demo.

[#66]: https://github.com/kairos-engineering/bob-platform/issues/66
