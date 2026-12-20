# history-analyst reads the stated facts in one step

_Accepted 2026-12-19. Builds on [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md) and [0083](0083-kai-rebuilds-once-per-reply.md)._

After 0083 a live edit case still failed before editing. history-analyst spent its 24 tool calls on 11 searchPages and 12 readPages looking for data the previous-tender PDFs already state as labelled statements, such as «Plazo del contrato: 12 meses.», and the turn was interrupted.

The demo already reads those statements with a deterministic parser, `readStatements`. history-analyst now gets a read-only tool, readStatedFacts, that runs the same parser over the attachments in one call and returns each statement as a fact with its exact quote and page. It returns nothing before the need is registered and leaves out every file that `conflicting` sets aside for a crossed, missing or unreadable code. It writes nothing.

The facts still go through reconstructTender, which checks every quote, page and tender code as before. reconstructTender itself does not change, so a rebuild with fewer facts still removes what it no longer places, and a datum from a page naming another tender stays a Pendiente. The prompt tells history-analyst to call readStatedFacts once and to use at most 6 readPages and searchPages calls, required general data first, for what the statements leave out.

Limits, permissions and the model's real query and reply do not change.

## Reproduce

Run `npx vitest run tests/demo-statements.test.ts tests/history-analyst.test.ts` and, with `DATABASE_URL` set, `npm run test:postgres`.
