# The buyer requests a new review from the chat

_Accepted 2026-12-19. Builds on the fixed review rules recorded in the changelog for #17, [0056](0056-buyer-asks-kai-for-the-tier-and-schedule.md) and [0057](0057-urgent-actions-derived-from-the-draft.md)._

The review rules ran only when publishing. A buyer who corrected a quantity or a total could not ask whether the discrepancy was gone, and repeating an unchanged request had no defined result.

A message that starts with «Vuelve a revisar la licitación» or «Revisa la licitación» is the person's order. Like the planning order in 0056, it runs before the model in every mode. Each request runs the fixed rules on the current draft, even when nothing changed since the last review, and the reply lists every blocking Hallazgo and warning. The result replaces the stored Hallazgos in one write as `consistency-reviewer`, on the draft the person owns and only if the draft did not change since it was read. A finding that still holds therefore appears once, and a fixed one disappears. Only the rules decide what blocks. Text inferred from prose stays a warning.

A request on another account's conversation or on a published Licitación gets a refusal and writes nothing. Proposals that apply one correction per Hallazgo (K15) are outside this decision.
