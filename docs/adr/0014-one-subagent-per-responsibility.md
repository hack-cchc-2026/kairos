# One subagent per responsibility, orchestrated by KAI and Bob

_Accepted 2026-12-19. Extends [0010](0010-two-agents-selected-by-account-role.md)._

KAI and Bob are orchestrators. They are the only ones that talk to the person, they delegate to subagents and they assemble the results. Each subagent has a single responsibility, writes only its own part of the Licitación or the Oferta, uses only the tools on its list and never calls another subagent. The server enforces the tool list and the write permissions.

KAI delegates to `history-analyst`, `budget-estimator`, `bases-writer` and `consistency-reviewer`. Bob delegates to `viability-analyst`, `offer-writer` and `offer-estimator`. The two estimators share the APU tool.

A single agent holding every stage would carry the whole Licitación in one context. It could also rewrite a clause while checking it, which the `consistency-reviewer` must not be able to do: it only writes Hallazgos.
