# The buyer asks KAI for the Tramo and the Cronograma

_Proposed 2026-12-19. Extends [0027](0027-budget-estimator-costing-tier-and-schedule.md), which gives `budget-estimator` the costing, procedure and schedule parts, and [0042](0042-december-indicator-demo.md). Keeps [0038](0038-final-budget-confirmation.md): publishing stays a separate act of the person._

0027 set the rules of the Tramo and the Cronograma, and publication refuses a Tramo that does not follow the Presupuesto referencial. No operation wrote either part. The costing could be computed from the chat, but the Tramo and the Cronograma of a rebuilt Licitación stayed empty, so the Las Condes journey could not reach publication.

**The person orders it from the chat.** «Calcula el tramo y el cronograma para publicar el 21-12-2026» runs one operation. It reads the stored Presupuesto referencial, classifies it at the UTM of the publication month, records whether the technical and economic analysis is mandatory, and schedules every milestone at the tier's minimum term on Chile's working days. «sin gran complejidad» or «de gran complejidad» answers the complexity. Without either, the analysis stays pending for legal when the amount does not decide it. Both parts are written in one transaction as `budget-estimator`, on the draft the person owns, after checking that it did not change since it was read.

**It runs before the model, in every mode.** The order is the person's, so it is a command of the KAI profile, like the APU corrections, and the same rules answer in demo and live mode. A message without a valid day gets a request for one and writes nothing. A draft without a Presupuesto referencial is refused with the reason, and nothing is written. Asking again after the Partidas or prices change recalculates both parts, so the stale-tier rule of 0027 clears.

## Considered options

- Let the model call a tool with the date. Rejected for now because the date and the complexity are facts the person states, and a command needs no paid call. A tool for `budget-estimator` can reuse the same operation later.
- Compute the Tramo and the Cronograma when the costing changes. Rejected because the planned publication date is the person's and may be unknown at that time.

## Consequences

The award date stays pending for Abastecimiento, as 0027 leaves it, until the person adds it to the same order: «… y adjudicar el 15-03-2027». A pending award holds publication, so this is how the person clears it. An award on or before the opening is refused and nothing is written. The UTM table covers November 2026 to January 2027 (0042), so a publication outside it leaves the Tramo pending. The planned publication is stored at noon in Santiago with the summer offset, which matches that window.

## Reproduce

Run `npm test -- tests/plan-process.test.ts` and `npm run test:postgres -- tests/plan-command.postgres.test.ts` against an isolated PostgreSQL server.
