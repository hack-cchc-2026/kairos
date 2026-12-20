# KAI rebuilds the draft once per reply

_Accepted 2026-12-19. Builds on [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md) and [0073](0073-register-need-lists-changes-awaiting-rebuild.md)._

Two live cases with gpt-6-luna failed in the first turn by repeating tools until the run stopped. Asked to rebuild and publish, KAI cycled readTender, registerNeed and readTender for 56.703 input tokens. After three previous-tender PDFs, history-analyst called reconstructTender twice near the end of the task, for 78.837 input and 9.328 output tokens.

Both prompts invited the repetition. KAI was told to register the full need whenever the person answers and never to call a value saved until readTender shows it, so a value the draft could not hold sent it back to the tools. history-analyst was told to call reconstructTender again when a path came back unverified. Each retry resent every fact.

KAI now calls registerNeed at most once per reply, and only when the person's latest message adds to the need or answers a question. It delegates to history-analyst at most once and reads the draft at most once after each call. A value still missing is reported as pending and the reply ends. history-analyst calls reconstructTender once. A path the server leaves unverified stays a Pendiente with its role and page, as for any other datum the server does not keep.

Limits, server checks and permissions do not change. A quote the model got wrong now waits for the person or a later turn instead of a second write in the same task.

## Reproduce

Run `npx vitest run tests/history-analyst.test.ts`. The live behavior needs `npm run live:cases`.
