# The Oferta is prepared by area and reviewed by two advocates

_Accepted 2026-12-19. Replaces Bob's subagents in [0014](0014-one-subagent-per-responsibility.md) and the Oferta rows of the permission table in [0018](0018-tender-and-offer-parts-and-publishing-rules.md). Amends [0019](0019-viability-verdicts-computed-by-rules.md), [0021](0021-requisites-stay-pending-until-the-person-confirms.md), [0022](0022-annexes-filled-by-ficha-path.md) and [0024](0024-offer-priced-from-sealed-quotes-and-sent-by-the-person.md). Extends [0016](0016-subagents-run-behind-a-server-delegate-tool.md), [0023](0023-offer-writes-build-on-the-stored-revision.md), [0031](0031-items-criteria-and-prices-in-tables.md) and [0032](0032-history-of-tender-and-offer-writes.md)._

Under 0014 Bob delegates by task. `viability-analyst` judges whether to bid, `offer-writer` fills the Anexos and drafts the technical offer, and `offer-estimator` builds and prices the APU. A supplier prepares an Oferta by area instead: legal, financial and technical, where the technical area includes the cubicación. Each task subagent holds pieces of several areas. The estimator decides both what a Partida takes, which is technical, and what it costs, which is financial. Nothing reads the finished Oferta the way the evaluation committee will, or checks what it commits the company to.

**Three subagents prepare, one per area.** `legal-analyst`, `financial-analyst` and `technical-analyst` replace `viability-analyst`, `offer-writer` and `offer-estimator`. Each keeps the rules its parts had under the earlier decisions, as listed under Consequences.

**The Viabilidad has three parts.** It stops being one part with one writer. Each area is a part written by its analyst through the same computation as today: code sets the verdict and the citations, and the analyst maps the Requisitos of the area to Ficha facts and drafts the reason. The area of a Requisito still comes from its published category and stage (0021), so the same rule decides which analyst maps it. The computed rules keep their areas: the budget range is economic, the region is technical and the document expiry is legal. Code still derives each area's verdict from its checks (0019), and every Requisito check stays pending until the person confirms it (0021). The recommendation still comes from the three verdicts. No writer owns it, so it is computed when the Oferta is read and is absent while an area is missing.

**The APU has two writers.** `technical-analyst` writes the structure of each Partida's APU: the kind, description, unit and yield of each Insumo. `financial-analyst` writes the price of each Insumo, the gastos generales and the utilidad. In `bob.offer_items` (0031) each writes its own columns. A price belongs to one Insumo and stays only while that Insumo exists with the kind and unit it was priced for, so the rule of 0024 that a daily wage never becomes an hourly one survives a change to the structure. An Insumo with no price leaves the unit price uncomputed, as a Pendiente does. Code computes the unit price with `src/tenders/apu.ts` and the person confirms it (0024). Neither analyst changes a Partida whose price the person confirmed; each reports it as kept.

**Who writes what.** One writer per part still holds (0018). The permission table becomes:

| Writer              | Parts                                                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `legal-analyst`     | The legal area of the Viabilidad, the Anexos and the Dudas                                                                                                           |
| `financial-analyst` | The economic area of the Viabilidad and the Oferta económica: each Insumo's price, the gastos generales, the utilidad and the unit price left pending for the person |
| `technical-analyst` | The technical area of the Viabilidad, the oferta técnica and the structure of each APU                                                                               |
| `buyer-advocate`    | Its review                                                                                                                                                           |
| `bidder-advocate`   | Its review                                                                                                                                                           |
| `bob`               | None                                                                                                                                                                 |
| `user`              | Every part except the three areas of the Viabilidad and the two reviews, and sending                                                                                 |

The Viabilidad and the reviews stay the judgment of their subagents, as the Viabilidad did under 0018.

**Etapas.** The preparation of each area is an Etapa. Its state is computed from its parts with the rules «Para enviar» runs, and is never stored. An Etapa is not started while none of its parts is written, has Pendientes while one of them is missing or «Para enviar» reports an issue in it, and is ready otherwise. A pending Requisito check does not hold an Etapa, since it does not block sending either. The only order between Etapas comes from the data: `financial-analyst` prices the Insumos that `technical-analyst` wrote, so a Partida with no structure has nothing to price.

**Revisión adversarial.** With the three Etapas ready, Bob delegates to two subagents that read the Oferta from opposite sides:

- `buyer-advocate` reads it as the evaluation committee: whether it is admissible under each Requisito, how each Criterio's published formula scores it, and what would get it rejected.
- `bidder-advocate` defends the company: the margin against the APU, guarantees, fines, deadlines, and commitments the Ficha de empresa does not back.

Each writes its own part of Hallazgos. A Hallazgo is one of `admissibility` or a `warning`, with an id, a description and the paths it observes. KAI's review ([0029](0029-consistency-review-as-pure-rules-citing-by-element-id.md)) has `blocking` Hallazgos because code computes them. These come from a model's reading, so none blocks. The server resolves each path and quotes the stored value, as 0019 does with Ficha facts, and reports back a path that does not exist. Neither subagent reads the other's review: no tool on either list reads it, and Bob's instructions start each task without the other's report. The person does not edit either review. The reviews stay with the supplier, like the Viabilidad, the APU and the Dudas (0024).

**The buyer's private parts stay out of the review.** `buyer-advocate` is a subagent of Bob. It reads the published parts of the Licitación and the parts of the Oferta the buyer receives once it is sent: the Anexos, the technical sections and the price of each Partida with the total (0024). It never reads KAI's APU, the Presupuesto referencial, the Hallazgos or the Visaciones (0018), because the supplier would see the buyer's estimated cost through its Hallazgos. It does not read the Ficha, Bob's APU, the Viabilidad or the Dudas either, since the committee does not. `bidder-advocate` reads the published Licitación, the Ficha and every part of the Oferta except the other review.

**A review is current until the next write.** Each review names the revision of the Oferta's history (0032) it read. A later write to any part other than the two reviews leaves it stale. The reviews do not make each other stale, since neither reads the other. Bob starts them once the three Etapas are ready. The server adds no gate for that: resolving a Pendiente is a write, so a review made before it is already stale.

**Sending.** Only the person sends (0024). Sending now also requires both reviews current at the revision being sent. No Hallazgo blocks it. Only `buyer-advocate` writes a Hallazgo of admissibility, and only when it cites the published Requisito or the required Anexo field the Oferta fails. The person has to acknowledge each of those to send. The acknowledgment travels with the send: `POST /api/conversations/:id/offer/submit` takes, next to `baseRevision`, the ids of the admissibility Hallazgos the person acknowledged, and the server refuses a send that leaves one out. It is not a write of its own, so it leaves no review stale, and the `submit` row of the history (0032) records who acknowledged them and when. Every other Hallazgo warns and the person decides, as with the budget warnings of 0024. «Para enviar» names a missing or stale review and each admissibility Hallazgo still to acknowledge.

**Bob orchestrates.** Bob writes no part and only delegates (0016, 0018). It now has five subagents, each with its own tool list and limits (0009). Their model calls and paid searches count against the deployment's spend cap (`SPEND_CAP_USD`) like every other call. KAI does not change.

## Considered options

- Keep the three task subagents and add the two reviewers. Rejected because the supplier prepares an Oferta by area, and a subagent cut by task holds pieces of several areas.
- A stored state machine of Etapas. Rejected because a fixed sequence would refuse a correction to an earlier part, and under 0023 the person and the writers correct any part at any time on top of the stored Oferta.
- One reviewer for both sides. Rejected because one report cannot argue opposite interests without leaning toward the first one it takes up.
- Letting `buyer-advocate` read KAI's private parts to judge like the buyer. Rejected because the supplier would see the buyer's estimated cost, which 0018 keeps with the buyer.
- Blocking sending on a Hallazgo, of admissibility or any other. Rejected because a model's reading of text would stop an act of the person. 0021 took that power away from the Viabilidad, and in 0029 a Hallazgo the model adds never blocks KAI's publish gate. A wrong Hallazgo would hold sending until the Oferta changed and a new review cleared it. The person reads it and decides, as with the warnings of 0024.

## Consequences

The Oferta moves to a new format version: each area of the Viabilidad and each review is its own part, and each APU splits into structure and prices. A migration moves the stored drafts: each area of a stored Viabilidad becomes its part and the stored recommendation is dropped, since code computes it. A submitted Oferta cannot change, so, as in 0021, the migration stops and asks for a decision if one exists in format 2.

Bob's instructions, tools, permission table and tests are rewritten, with tests for each permitted and denied write of the five subagents and the person. The reviews add two delegations per Oferta, and any write after them calls for both again before sending.

Rules of earlier decisions that name a removed subagent pass on as follows:

- 0019 and 0021, `viability-analyst`: each analyst maps the Requisitos of its area to Ficha facts and drafts its area's reason from the computed verdict.
- 0022, `offer-writer`: `legal-analyst` fills the Anexos by Ficha path and records the Dudas. `technical-analyst` drafts each technical section or leaves it pending with its reason.
- 0023, `offer-writer`: every writer builds its write on the Oferta read under the row lock, as `fillAnnexes`, `writeTechnicalOffer` and `priceItems` do today.
- 0024, `offer-estimator`: `financial-analyst` prices from Ficha costs and sealed quotes, holds `searchPrice` with its two searches per Partida per turn, and never writes an amount. `technical-analyst` writes the Insumos it prices.
- 0014, the APU the two estimators share: on Bob's side, `technical-analyst` and `financial-analyst` now write it together.

A model's reading of text still never blocks an act of the person, as in 0021 and 0029. A wrong admissibility Hallazgo costs the person one acknowledgment. The required citation points to a published Requisito or Anexo field the person can read next to the Oferta before acknowledging it.

Bob's instructions forbid scores and probabilities of award. In its Hallazgos `buyer-advocate` may state the points a Criterio's published formula gives the Oferta. Neither it nor Bob gives a probability of award.

These glossary terms appear or change, and enter the glossaries with the implementation:

- **Etapa**, new in Preparación de ofertas: the preparation of one area of the Oferta, with a computed state. The Etapa financiera writes the área económica of the Viabilidad and the Oferta económica, so the glossary ties «financiera» to «económica» or keeps one of the two words.
- **Revisión adversarial**, new: the reading of the ready Oferta by `buyer-advocate` or `bidder-advocate`. The platform glossary lists «Revisión» as a word to avoid for a Versión, so the term keeps its adjective, and a revision of the history (0032) needs its own Spanish word.
- **Hallazgo** enters Preparación de ofertas: a risk an advocate finds in the Oferta, with its paths and severity. The person acknowledges one of admissibility before sending. KAI's Hallazgos still do not cross to Bob, and `GLOSSARY-MAP.md` says so.
- **Cubicación**, new: here the Insumos and yields of each Partida's APU. The quantity of each Partida is the one the buyer publishes, and the Oferta cannot change it.
- **Viabilidad** and **Enviar** change their definitions. `GLOSSARY-MAP.md` and the platform's Subagente entry, which names `offer-writer`, list the new subagents.
