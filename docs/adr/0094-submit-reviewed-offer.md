# Acknowledge the current committee findings at submission

Replaces the temporary closure in [0052](0052-bob-offers-stay-drafts-until-the-two-reviews-exist.md) with the send rule of [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md). Keeps [0024](0024-offer-priced-from-sealed-quotes-and-sent-by-the-person.md) and the history of [0092](0092-offer-history.md).

The supplier sends baseRevision and acknowledgedIds, an array of unique admissibility IDs (omission means empty). The locked operation checks the exact base, the existing content rules, both reads against the last preparation write, and exact coverage of current admissibility findings. Warnings require no action. A stale base returns 409 and unmet requirements return 422. Acknowledging separately would itself change the base, so migration 0013 stores those IDs only on the immutable submit snapshot alongside account and time. Already sent offers are never reassessed. The buyer projection stays unchanged.
