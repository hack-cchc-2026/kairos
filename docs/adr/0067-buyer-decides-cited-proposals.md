# The buyer accepts or rejects a cited proposal per Hallazgo

_Accepted 2026-12-19. Builds on [0063](0063-buyer-requests-a-new-review.md) and [0065](0065-buyer-edits-the-tie-break-rule.md)._

A Hallazgo told the person what was wrong but offered no correction. The person had to find the right value and type it in another form.

Revisión final now lists, for each blocking Hallazgo the rules can resolve from a cited source, one proposal with the current value, the proposed value and the datum paths it comes from. The first rule covers Criterios whose weights do not add up to 100 when the approved matrix of the previous Licitación maps each Criterio to one weight. A Hallazgo without such a source gets no proposal. Nothing is guessed.

The person accepts or rejects each proposal. Both decisions go through the shared Revisión final write: lock, revision check and one history row with the person as author, the decision, the previous value and the proposed value. A stale revision answers 409 and changes nothing, so a proposal computed on an old version is never applied.

Accepting applies only that correction to the Criterios and reviews the draft again with the fixed rules, replacing the stored Hallazgos, so the corrected one disappears without duplicates. Rejecting keeps the draft. The history row keys the rejection by the Hallazgo and the proposed value, and that same proposal is not offered again. A different proposal for the same Hallazgo is offered.

KAI has no tool for this write. Only the owner of the conversation decides.
