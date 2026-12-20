# The guided interview and final review share one available budget

_Proposed 2026-12-19. Integrates [0036](0036-guided-repurchase-review.md) and [0038](0038-final-budget-confirmation.md)._

A buyer can edit the Presupuesto disponible in the guided interview or in Revisión final. If those screens keep independent values, saving another answer or reconstructing the draft can restore an older budget.

Keep the interview in `Ficha.review` and expose the amount and confirmation in `Ficha.amountReview`. While the Ficha has unsaved edits, hide the link to Revisión final. Under the existing draft lock, copy a changed budget to the registered need and the interview answer. An external change to that answer advances the interview revision so a stale form cannot overwrite it. Preserve the guided interview's positive CLP requirement. An omitted budget change retains the guided answer. An explicit pending budget clears it.

Only the receipt in 0038 confirms the amount. A change to the available budget invalidates that receipt. An edit to an unrelated answer leaves it valid. Neither saving interview answers nor recording a chat response creates a receipt.
