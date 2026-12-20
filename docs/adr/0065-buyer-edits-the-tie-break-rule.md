# The buyer validates, changes or removes the tie-break rule

_Accepted 2026-12-19. Builds on [0055](0055-previous-weights-as-criteria-proposal.md), [0059](0059-buyer-writes-pending-clauses-in-final-review.md) and [0061](0061-buyer-defines-the-technical-rubric.md)._

The drafting rules write a fixed tie-break, or leave it pending when the weights do not sum 100. The person could not change it. A missing rule blocked publication with no way to resolve it from the app.

Revisión final shows the saved rule. When none is saved or it is pending, it shows the drafting rule as KAI's proposal. The buyer can validate the proposal, rewrite it or remove a saved rule. The write changes only `criteria.tieBreak`. The Criterios and their weights stay as saved. It goes through the same lock, version check and history as the other writes of Revisión final, keyed `criteria.tieBreak`. A stale revision answers 409 and changes nothing.

Removing the rule keeps the draft editable. The review rule then reports a blocking Hallazgo, so publication is refused until a rule is saved again. KAI has no tool for this write.

The three Revisión final writes now share one server operation. It reads the draft under lock, checks the revision, applies the change and records one history row.
