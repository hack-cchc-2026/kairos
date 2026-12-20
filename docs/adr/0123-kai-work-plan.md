# KAI reads the buyer's work plan

This extends [0086](0086-workspace-derived-from-what-the-account-reads.md)
and updates the presentation in [0109](0109-current-plan-step.md) and
[0117](0117-progreso-in-spanish-at-the-display.md). The assistant could
describe a successful upload while the plan showed zero progress. A second
table in a reply also became stale as soon as the buyer continued working.

Derive both views from the same account-scoped conversation, Ficha and
technical proposals. Count registered need, received files and files with
saved pages separately. Keep reconstruction tied to a saved previous tender.
Track historical confirmations separately from the new budget. The plan
stores nothing of its own. An active turn can show its translated activity
in both places. A current step alone still indicates no running work.

Explicit status questions use a fresh snapshot. The orchestrator can read
the same steps through readTender. A saved reply remains a record of that
turn. Omit the old duplicate management table when rendering KAI replies
and keep the stored messages, citations and unrelated tables intact.
