# Urgent actions show in the buyer's chat

_Accepted 2026-12-19. Builds on [0057](0057-urgent-actions-derived-from-the-draft.md)._

Urgent actions only showed inside the Ficha tab, under «Acciones pendientes». A buyer talking to KAI with another tab open, or none, did not see them. K16 asks for the urgent notice inside the platform, in the chat, with a link to the action and a count that does not clear when the notice is opened.

The chat column now shows «Acciones urgentes (n)» above the conversation while the Licitación is a draft with urgent actions. Each row names the role, the reason and links to Revisión final, where the action is taken. The section is a `status` live region, so screen readers announce a new count.

The notice has no dismiss control and stores no read state. The actions still derive from the draft, as in 0057, so opening a link changes nothing and the count drops only when the draft resolves an action. A published Licitación shows no notice. Publication rules do not change.

## Reproduce

Run `npx vitest run tests/urgent-notice.test.ts`.
