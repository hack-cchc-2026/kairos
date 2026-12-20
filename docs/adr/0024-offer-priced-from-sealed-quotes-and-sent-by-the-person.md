# The Oferta is priced from sealed quotes and Ficha costs, and only the person sends it

_Accepted 2026-12-19. Extends [0012](0012-unit-price-analysis-for-both-agents.md), [0014](0014-one-subagent-per-responsibility.md), [0021](0021-requisites-stay-pending-until-the-person-confirms.md) and [0023](0023-offer-writes-build-on-the-stored-revision.md). Replaces the rule of [0018](0018-tender-and-offer-parts-and-publishing-rules.md) that Bob submits the Oferta._

Bob's `offer-estimator` builds the APU for each published Partida and stores it in the Oferta. Three rules decide what a price can be, and code computes every amount.

**Where a price comes from.** Each Insumo's price comes from one of three sources:

- A unit cost the company declared in its Ficha de empresa (`costs`). It prices only an Insumo of the cost's own kind and unit, so a daily wage never becomes an hourly one. It is stored as a `user` source dated the day it was taken, the same shape as a price the person corrects.
- A price published on the web in Chile, found by the `searchPrice` tool. The server asks OpenAI's Responses API for one `web_search` call. It keeps the price only when the reply gives a whole amount of pesos and cites exactly one page, since with two pages nothing tells which one holds the price. It then signs amount, URL and date with HMAC-SHA256 using the server secret. `priceItems` accepts a quote only with a valid seal, so the model cannot type an amount and claim a URL.
- A Pendiente with its reason, when neither exists. The model never writes an amount.

A Partida gets at most two searches per turn. A search costs USD 0.01 plus its tokens. That cost is added to the turn's spend before the next model call, and the turn's budget check and `runs.cost_usd` both include it. The flow works without the web: when the search fails, finds no price or cites no page, the Insumo stays as a Pendiente.

**Who sets the price.** The APU module in `src/tenders/apu.ts` computes the unit price with exact decimals, rounding half up. It holds nothing specific to Bob, so KAI's estimator can price with it too. The unit price of each Partida stays a Pendiente until the person confirms it or types another. Once the person confirmed a Partida's price, a new estimate leaves that Partida as it is and reports it as kept, as 0023 asks of every writer. Each Partida's total is its unit price × quantity rounded to the peso, and the Oferta's total is the sum of those totals, so the rows the buyer reads add up to it. Two warnings compare the total with the Presupuesto disponible: one above the budget, one under half of it, where the Oferta may be judged temeraria. They warn and do not block sending.

Sending is blocked while a Partida's price has no APU behind it, so every price the buyer receives has a breakdown the supplier can explain. It is also blocked while an Anexo money field scored by a Criterio differs from the total, since that field carries the offer's price. «Para enviar» says why a filled value blocks, not only that it does.

**Who sends.** Only the person sends. The permission table no longer lets `bob` submit, which replaces 0018's "Bob submits". `POST /api/conversations/:id/offer/submit` takes the `baseRevision` the person read, like a save. A stale revision gets a 409. No agent tool sends. A sent Oferta takes no more writes, from the person or from Bob.

**What the buyer reads.** The buyer of the tender sees each sent Oferta on «Ofertas recibidas»: the Anexos, the technical sections with the Criterio they answer, and the price per Partida with the total. The Viabilidad, the APU and the Dudas stay with the supplier.

## Considered options

- The model writes the price and the URL it read. Rejected because nothing would prove the URL holds that amount. The seal ties the amount to the search the server ran.
- Seal the quote to the Partida or the Insumo it was searched for. Rejected for now: the same material can serve several Partidas, and whether a product fits an Insumo is a judgment the person checks through the link shown under each Insumo.
- Search without a limit per Partida. Rejected because the milestone shares one spend cap, and a model looping on searches would spend it. The limit counts per turn: a new search only runs when the person asks Bob again.
- Round only the Oferta's total. Rejected because the rows the buyer reads would not add up to it.
- Block sending under half of the budget. Rejected because a company with its own machinery can bid low on purpose. The person reads the warning and decides.
- Show the buyer the supplier's APU. Rejected for symmetry with 0012: the buyer keeps its APU private, and so does the supplier.

## Consequences

Every amount in a sent Oferta traces to a Ficha cost, a cited web page, or a value the person typed, through an APU. A web price ages: the tab shows the date it was read, and the person corrects it if it changed. A paid search, like a model call, is checked against the cap before it runs, so a turn can pass the cap by the call in flight. KAI's estimator branch carries its own copy of the same formula. Moving it onto this module is left to KAI's work.
