# The buyer defines the rubric of the technical Criterio in Revisión final

_Accepted 2026-12-19. Builds on [0031](0031-items-criteria-and-prices-in-tables.md), [0055](0055-previous-weights-as-criteria-proposal.md) and [0059](0059-buyer-writes-pending-clauses-in-final-review.md)._

The drafting rules leave the formula of the technical Criterio pending for Abastecimiento until a rubric names each sub-factor, its points, its evidence and the place of the offer that holds it. No screen let the person give that rubric, so a drafted Recompra stayed blocked.

While the formula is pending, Revisión final shows one sub-factor per technical-offer section. Each starts with the section title, and the buyer gives its points and the evidence it must show. Each sub-factor awards all its points or none. The server recomputes the formula with the same drafting rules and changes only the technical Criterio's formula and sources. Its weight, the other Criterios and the tie-break stay as saved. An incomplete rubric keeps the formula pending.

The write takes the same lock, version check and clause history as [0059], keyed by the Criterio id. KAI has no tool for it, and no rubric is ever scored automatically. Thresholds and sub-factors on Anexo fields remain available to the drafting rules but are outside this form.
