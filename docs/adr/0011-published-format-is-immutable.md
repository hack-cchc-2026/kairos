# The published format is immutable for Bob

_Accepted 2026-12-18. Extends [0010](0010-two-agents-selected-by-account-role.md)._

KAI defines the Ficha, the Partidas and the Anexos of a Licitación, following the sections of Mercado Público. Bob fills that format without adding, removing or renaming fields, and the server rejects an Oferta that does not match it. A published Licitación cannot be edited. The format is the contract between the two agents, so the rule is enforced on the server and does not depend on either agent's instructions.

A Licitación and an Oferta are stored as JSON, validated by one schema per document type, and each row records the schema version it was written with. Where their tables live is decided in [0015](0015-one-postgresql-schema-per-agent.md).

## Consequences

Amending the bases of a published Licitación is out of scope. Supporting it requires a new decision.
