# Only an affirmed historical amount counts as confirmed

_Accepted 2026-12-19. Modifies the confirmation rule of [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md). Leaves [0038](0038-final-budget-confirmation.md) unchanged._

[0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md) accepts a confirmation when the buyer's own message holds the quote and writes the amount with all its digits. It never asks whether the message says yes. KAI's demo registered all three amounts from «No confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.», and the server accepted them. A live model can make the same mistake.

The server now also requires the message to affirm the amount. It splits the message into sentences at punctuation, never at a thousands separator. It then splits each sentence before «pero», «sino», «excepto», «salvo» and «menos». An amount stays pending in these cases:

- Its sentence holds a question mark, a doubt such as «creo», «tal vez» or «no estoy segura», a conditional «si» or «aunque», or a confirming verb that is not in the indicative present, such as «confirma», «confirmar» or «confirmaría».
- Its clause holds a negation, exclusion or rejection, such as «no», «ni», «excepto», «rechazo» or «incorrecto».
- The message states the same amount twice and refuses either statement.

A partial confirmation records only the affirmed amounts. «Confirmo el estimado $500.000.000, pero no el adjudicado $234.892.700» confirms the estimated amount alone. «Sí» and «Si,» followed by a comma remain affirmative. A plain statement of the amount without a verb still counts, as in 0026. `src/tenders/affirmation.ts` holds the rule. The server's `confirmationIssues` and KAI's demo turn both call it. The demo answers a refused confirmation without registering the need. KAI's instructions tell the model to register only affirmed amounts.

The rule errs toward pending. A false refusal costs one more question. A false confirmation lets a disputed amount reach publication. The final Presupuesto disponible confirmation stays the separate K5 action of [0038](0038-final-budget-confirmation.md). No chat message confirms it.

## Reproduce

Run `npm test -- tests/history.test.ts` and `npm run test:postgres -- tests/kai-demo.postgres.test.ts` against an isolated PostgreSQL server. The demo cases cover the refused third turn, a partial confirmation and the affirmative case.
