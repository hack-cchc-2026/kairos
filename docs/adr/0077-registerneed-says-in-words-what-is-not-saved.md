# registerNeed says in words which stated changes are not saved

_Accepted 2026-12-19. Builds on [0073](0073-register-need-lists-changes-awaiting-rebuild.md) and [0075](0075-registerneed-stores-a-stated-contract-length.md)._

In a live trial after 0075, the previous tender's synthetic PDF lacked several required fields of the general part, so the draft held no `general`. registerNeed stored the 18-month deadline in the need, could not place it in the draft and listed `awaitingRebuild: ["deadlines"]`. KAI still told the person «el plazo del nuevo contrato quedó en 18 meses».

registerNeed now also returns `notSaved` whenever `awaitingRebuild` lists a change: a sentence that names each change as NOT saved in the draft and tells KAI to say it is pending, never saved. When the deadline waits because the draft has no general part, the sentence says so and that the required general data stay pending until history-analyst rebuilds them or the person gives them. KAI's instructions forbid filling that data itself.

The server still never invents general data, and what registerNeed writes does not change.

## Reproduce

Run `npx vitest run tests/awaiting-rebuild.test.ts` and `npm run test:postgres -- tests/tender-tools.postgres.test.ts tests/reconstruct-tender.postgres.test.ts`.
