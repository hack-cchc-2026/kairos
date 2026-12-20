# Buyers resolve urgent actions in a workspace tab

This replaces the chat notice in [0081](0081-urgent-actions-show-in-the-buyer-chat.md) and the list in Ficha in [0057](0057-urgent-actions-derived-from-the-draft.md). Both lists sent the buyer to Revisión final and left them to find the relevant form.

A bell in the workspace header opens «Acciones urgentes» for the current draft. The tab groups cards by what the buyer needs to supply, authorize or decide. Each card shows the reason, the responsible role and the next step. A proposed correction shows the current value, the proposed value and its source before the buyer decides.

The bell counts pending cards. Reading a card leaves the count unchanged. Missing sections without citations count separately. A conflict between two dates belongs to that pair of milestones. A correction and the finding it addresses share one card. Rejecting a correction leaves the underlying problem open.

The card shows the outcome of the action and the workspace reads the draft again. An error stays with the action that failed. The same server checks on ownership and revision apply in the tab and in Revisión final. The buyer must still explicitly confirm the current amount under [0038](0038-final-budget-confirmation.md). Publishing remains a separate step in Revisión final.

Run `npm test -- tests/urgent-actions.test.ts tests/proposals.test.ts` and `npm run e2e -- e2e/urgent-actions.spec.ts --workers=1` against an isolated local demo.
