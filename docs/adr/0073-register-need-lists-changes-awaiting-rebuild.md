# registerNeed lists the stated changes the draft does not hold yet

_Accepted 2026-12-19. Builds on [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md) and [0044](0044-only-affirmed-historical-amounts-count.md)._

In a live trial the buyer asked «Cambia solo el plazo del contrato a 18 meses». KAI answered that it had edited the plazo, but `general.contract.durationMonths` stayed empty. KAI itself cannot write the general part. registerNeed stores the new deadline in the need, and only a rebuild by history-analyst carries a changed scope, quantity or deadline into the draft. registerNeed returned only the tender id, so nothing told KAI the value was not saved.

registerNeed now also returns `awaitingRebuild`: each changed dimension whose stated value the draft does not hold yet. A change without a value waits for the person, and the budget never reaches the draft through the need, so neither is listed. KAI's instructions say to rebuild with history-analyst, check the value with readTender, and never call a value saved until readTender shows it.

Write scopes, the rebuild and the confirmation of amounts do not change.

## Reproduce

Run `npx vitest run tests/awaiting-rebuild.test.ts` and `npm run test:postgres -- tests/tender-tools.postgres.test.ts`.
