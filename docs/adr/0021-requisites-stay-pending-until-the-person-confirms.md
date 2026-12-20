# Requisitos stay pending until the person confirms them

_Accepted 2026-12-19. Amends [0019](0019-viability-verdicts-computed-by-rules.md) and [0020](0020-each-offer-has-its-own-conversation.md). Applies the format rule of [0018](0018-tender-and-offer-parts-and-publishing-rules.md) to Ofertas._

Under 0019 the `viability-analyst` marked a Requisito as met by citing any fact that exists in the Ficha de empresa, and chose the Requisito's area. Review showed the consequence: citing the company's legal name for "three similar services" turned the recommendation from participate with pending items into participate. The model was deciding the result, which 0019 set out to prevent.

A published Requisito is text, so code cannot tell whether a fact fulfills it. Every Requisito check is now pending. The analyst still cites the Ficha facts that support it, and the person sees them next to the Requisito and confirms. The area of a Requisito comes from its published category and stage. An administrative Requisito to make an offer goes to legal. An administrative Requisito to sign the contract, such as a guarantee, goes to economic, where issue #18 places guarantees. Technical goes to technical and economic to economic. Only the rules computed in code can now make an area viable or not viable.

The region rule compares the buyer's region, the only location the Licitación publishes. Regions are matched by a canonical code for each of Chile's sixteen regions, so "Región Metropolitana de Santiago" and "Metropolitana" are the same region. A known region outside the company's regions stays unmet, as the acceptance of issue #18 asks. A name that is not one of Chile's regions, or a Ficha without regions, leaves the check pending.

The document rule compares each expiry with the closing day in Santiago. A closing at `2027-01-21T01:00:00Z` falls on 20 January there.

The analyst drafts the reason of each area and is told to start from the computed verdict. Code does not check that the draft agrees with the verdict. The Oferta shows the computed verdict and its citations next to the draft.

The Viabilidad citations changed shape, so the Oferta format moves to version 2. Migration `0006_offer_format_v2` removes the format 1 Viabilidad from every draft, since Bob can compute it again. A submitted Oferta cannot change, so if one exists in format 1 the migration stops and asks for a decision.

An Oferta stored before 0020 has no conversation. Choosing its Licitación now gives it one, instead of refusing. An Oferta is shown in a conversation only when the conversation's owner owns the Oferta. An Oferta write checks the turn's signal after it gets the row lock, so a turn that ended while waiting commits nothing.

## Considered options

- Structured conditions extracted by the model, such as a minimum count of services within some years, checked in code. Rejected for this delivery: the model would still choose the threshold and which services are similar, and the Requisito format belongs to KAI.
- Restricting which Ficha sections can answer each category. Rejected because a legal document cited for a guarantee would still be met on the model's word.
- A buyer outside the company's regions as pending, since a buyer in Santiago may contract a service in Aysén. Rejected because the acceptance of #18 asks for not viable, and the Licitación publishes no other location. A place of execution would need a field in KAI's format.
- Reasons written by code from the checks. Rejected because the brief gives the draft to the model. Only the verdict is kept out of its hands.

## Consequences

A Licitación that publishes Requisitos yields at best participate with pending items. Participate needs a Licitación whose computed rules are all met and that publishes no Requisito. Decline comes only from a computed rule: the Presupuesto disponible outside the company's amount range, or a known region outside its regions.
