# An Insumo's load forecasts the volume the bidder moves

_Proposed 2026-12-19. Extends [0054](0054-bidder-cubicacion-forecasts-consumption-from-the-published-quantity.md) and the APU structure of [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md)._

0054 forecasts each Insumo's consumption from its yield and the published quantity. It left C2 open: the bidder plans 30 trips of 10 m³ for the 750,9 m the buyer publishes and later revises them to 36, and the Oferta could not show the 300 → 360 m³ it moves or the cost of the trips.

**An Insumo may carry a load.** `technical-analyst` may add to an Insumo of the APU structure what one unit carries, such as `{ amount: 10, unit: "m³" }` for a viaje. The field is optional, so stored Ofertas still parse and no migration runs.

**The forecast reads the volume and the direct cost.** Next to the consumption, the forecast multiplies it by the load, and by the Insumo's current price when one fits its kind and unit (0033). 30 trips at 10 m³ and $50.000 read 300 m³ and $1.500.000; 36 read 360 m³ and $1.800.000. Without a price the cost is absent and the unit price stays uncomputed. All of it is computed when the Oferta is read and never stored. The published 750,9 m do not change and no volume is recorded as executed.

## Considered options

- Store the planned trips and volume in a new part. Rejected because the yield already holds the trips per unit of the Partida, and a second value would go stale.
- A separate cubicación table. Rejected because it needs a migration that the demo does not justify.

## Consequences

Técnica states trips as a yield per unit of the Partida, so 30 trips over 750,9 m is a yield of 30 ÷ 750,9. The forecast rounds to a millionth and reads back 30. The Oferta tab shows the trips, the volume and the direct cost on the Insumo's line. The buyer's projection (0024) carries none of it.

## Reproduce

Run `npm test -- tests/offer-pricing.test.ts` and `npm run e2e -- e2e/bob.spec.ts` against the demo.
