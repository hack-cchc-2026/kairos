# Tender and offer parts, pending data and publishing rules

_Accepted 2026-12-19. Extends [0011](0011-published-format-is-immutable.md), [0012](0012-unit-price-analysis-for-both-agents.md), [0014](0014-one-subagent-per-responsibility.md) and [0015](0015-one-postgresql-schema-per-agent.md)._

The Licitación document in `kai.tenders` and the Oferta document in `bob.offers` are split into named parts, and each part has exactly one subagent writer, fixed in a permission table on the server. The Mercado Público sections of the Ficha are spread across those parts by who writes them, so the schedule belongs to the `budget-estimator` and the Requisitos to the `bases-writer`. KAI and Bob write no part: KAI publishes and Bob submits. The owning account can correct any part except the Hallazgos and the Viabilidad, which stay the judgment of the `consistency-reviewer` and the `viability-analyst`. Visaciones are written by the owning account, because a Visación is a person's approval and the reviewer only writes Hallazgos. The server takes the account from the session and the writer from the engine, never from the written value.

A Pendiente takes the place of the missing value, with the role that must resolve it, so a field cannot be filled and pending at once. Publishing requires every public part, no Pendiente, no blocking Hallazgo, Criterios that add up to 100% and a tie-break rule. Submitting an Oferta requires every required Anexo field, a text for every technical section and a price for every Partida, with no Pendiente.

The published Anexos, Partidas and technical sections define the schema of the Oferta. The Oferta stores values under the published ids, so an added or renamed field arrives as an unknown key and is rejected with its path, and field names and order always come from the Licitación. Bob reads only the public parts. KAI's APU and Presupuesto referencial, the Requerimiento, the Licitación anterior, the Hallazgos and the Visaciones stay with the buyer.

A PostgreSQL trigger on `kai.tenders` and `bob.offers` rejects any update or delete of a published Licitación or a submitted Oferta, on top of the server rule, so no other write path can bypass 0011. An account cannot be deleted while it owns a Licitación or an Oferta.

## Considered options

- A list of Pendientes beside nullable fields. Rejected because a field could be empty with no Pendiente, or filled while still listed.
- One Ficha part with write permissions per section. Rejected because a permission per field path is harder to read and to test than a fixed list of parts per writer.
- Storing the Anexo field labels in the Oferta. Rejected because a stored label is a field Bob could rename.

## Consequences

Changing who writes a part means changing the permission table and recording it in a new decision. Every connection, from the app, from drizzle-kit and from the tests, pins `search_path` to `public`: a role named like an agent schema, such as the local `bob` role, would otherwise put that schema first, and later migrations that create tables without a schema would land in it. The pin lives in the connection and not in the database, so a migration role that does not own the database still works and other clients keep their own setting. A Licitación stays readable only under the schema version it was written with; a new version needs a migration of the stored documents.
