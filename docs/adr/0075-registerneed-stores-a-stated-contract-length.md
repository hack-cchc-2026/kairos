# registerNeed stores a stated contract length in the draft

_Accepted 2026-12-19. Changes [0073](0073-register-need-lists-changes-awaiting-rebuild.md) for the contract length. Builds on [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md)._

ADR 0073 made registerNeed list each stated change the draft does not hold yet, so KAI stopped claiming the plazo was saved. The live trial «Cambia solo el plazo del contrato a 18 meses. No cambies nada más.» still left `general.contract.durationMonths` empty: KAI registered the need and did not rebuild, and a rebuild would also redo every other datum.

registerNeed now writes a stated contract length into the draft at once, inside the same locked transaction that stores the need. It applies only when:

- the need keeps the same previous tender, so the Ficha is not discarded;
- the person gave the new value: a positive whole number of months. A change without a value, a negation or an ambiguous request registers nothing;
- the draft already holds its general part. Otherwise the value waits for a rebuild and `awaitingRebuild` lists it, as in 0073;
- the Licitación is a draft. A published one is refused with 409, as before.

The write changes only `general.contract.durationMonths` and drops that datum's PDF source, since the page no longer backs the value. The person's message is its origin. Every other datum, source, confirmed amount and the amount review stay as they were. A later rebuild keeps the value, because history-analyst already applies the stated deadline.

Scope and quantities still reach the draft only through a rebuild, as in 0073.

## Reproduce

Run `npx vitest run tests/history.test.ts -t "registering a need"` and `npm run test:postgres -- tests/reconstruct-tender.postgres.test.ts -t "contract length"`.
