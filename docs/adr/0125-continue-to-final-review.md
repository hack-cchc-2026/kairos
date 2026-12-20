# Continue preparation through final review with open decisions

This changes the stopping rule in [0083](0083-kai-rebuilds-once-per-reply.md)
and extends [0063](0063-buyer-requests-a-new-review.md),
[0123](0123-kai-work-plan.md) and [0124](0124-draft-with-open-scope.md).
A buyer can ask for the entire draft while an answer is outstanding. Stopping
at the first missing datum prevented the buyer from reviewing the rest.

Keep the single reconstruction attempt per turn. After reconstruction,
«Avanza hasta la revisión final» runs the existing missing-sections writer
and then the consistency reviewer on the newly read draft. Each writer
checks the owner's current draft and cancellation before saving. Repeating
the order preserves existing sections and replaces the review findings.
When reconstruction is still needed, leave the turn to KAI and its history
analyst. A request limited to checking sources does not trigger drafting.

Show missing general data and a missing new budget as decisions once the
reconstruction records them. Like other open decisions they leave the next
independent step available. The final review can be current while the
draft still has publication blockers. Keep the buyer's confirmation and
publication rules from [0038](0038-final-budget-confirmation.md).
