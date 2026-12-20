# Urgent actions are derived from the current draft

_Accepted 2026-12-19. Builds on [0038](0038-final-budget-confirmation.md) and the review rules recorded in the changelog for #17._

A buyer had to open Revisión final to learn that a Hallazgo or the Presupuesto disponible blocks the Licitación. Stored notices could drift from the draft: a notice marked as read could hide a blocker that still holds, and a corrected blocker could leave a stale notice.

Ficha lists the urgent actions of a draft and counts them. Each read derives them again from the draft. There is one action per blocking Hallazgo of the fixed review rules, keyed by rule and by the element its citations share, and one action while a Presupuesto disponible awaits confirmation, keyed by that amount. Warnings never count.

Opening or reviewing again changes nothing. Fixing the draft removes the Hallazgo's action. Only the buyer's confirmation in Revisión final removes the amount action, and a new amount brings it back. Confirming never publishes. Ficha is read only by the owner of the conversation, so another account neither sees nor resolves the actions. The agent has no tool that writes a confirmation.

Notices stay inside the platform. A published Licitación has no urgent actions.
