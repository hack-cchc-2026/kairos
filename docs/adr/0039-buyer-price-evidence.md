# Buyer price comparisons

Extends [0012](0012-unit-price-analysis-for-both-agents.md), [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and the proposal [0027](0027-budget-estimator-costing-tier-and-schedule.md) for #58.

The estimator reads a buyer-supplied apu.txt manifest and structured offer pages from this conversation only. Match the registered prior process and the authorized bidder and filename pair. Match family, specification, unit, scope and conditions exactly. Average each comparable row once with integer arithmetic, rounding half up to CLP. Store the private comparison, including excluded rows and their first mismatch, under optional costing.study. Existing version 1 documents still parse.

Only a gap permits a catalog lookup. A fixed HTTPS catalog receives no query or document content. Demo uses simulated prices. Absent or invalid evidence leaves the amount unset. The buyer reviews a separate decision through an exact chat command handled before model invocation. No model tool accepts a decision. Bind it to the signed-in owner and Chilean date and preserve its original evidence on replay. Reject stale writes under the tender lock. A new process clears its predecessor's study. The pending review holds publication independently of the available budget.
