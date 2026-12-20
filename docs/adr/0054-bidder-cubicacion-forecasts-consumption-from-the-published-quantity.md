# The bidder's cubicación forecasts consumption from the published quantity

_Proposed 2026-12-19. Extends [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md), where `technical-analyst` writes each Insumo's yield per unit of the Partida, and [0046](0046-bob-demo-prepares-by-area-before-the-adversarial-review.md)._

Under 0033 the Cubicación on Bob's side is the Insumos and yields of each APU, and the quantity of each Partida is the one the buyer publishes. The Oferta stored a yield such as 0,2 h/m but never said what it takes for the whole Partida, so the person had to multiply by hand to check it against the machine hours the company can put in (B10).

**Code forecasts each Insumo's consumption.** The consumption is the yield times the published quantity, in the Insumo's unit, rounded to a millionth so 0,2 h/m × 750,9 m reads 150,18 h. The Oferta tab shows it under each Insumo as «Consumo previsto». It is computed when the Oferta is read and never stored, so a change to the yield or to the published quantity updates it, and it cannot be confused with an executed volume. It needs no price: an Insumo without one still has its forecast, and the unit price stays uncomputed (0033). While the published quantity is pending there is no forecast.

**The published quantity does not change.** The forecast reads it and writes nothing. No writer gains a part.

## Considered options

- Store the forecast in the APU. Rejected because a stored value would go stale when the yield changes and would be a second source for the same number.
- Let Técnica write the forecast instead of the yield. Rejected because the APU prices a unit of the Partida, and 0033 keeps the yield per unit.

## Consequences

The forecast volume of trips in C2 (30 → 36 trips of 10 m³) needs a load per trip on the Insumo, which the format lacks. It stays a gap of the eval catalog until a format change adds it.

## Reproduce

Run `npm test -- tests/offer-pricing.test.ts` and `npm run e2e -- e2e/bob.spec.ts` against the demo.
