---
name: bob-database
description: Design or review Bob Platform PostgreSQL tables, Drizzle stores, constraints, versioned documents and migrations.
---

# PostgreSQL and Drizzle

Use Drizzle in persistence files for application reads and writes. Keep [application](../../../src/server/schema.ts) and [Better Auth](../../../src/server/auth-schema.ts) schemas in sync with migrations. Follow [ADR 0015](../../../docs/adr/0015-one-postgresql-schema-per-agent.md) for ownership.

| Schema   | Owns                                                                          |
| -------- | ----------------------------------------------------------------------------- |
| `public` | Shared engine, identity, conversations, memory and files                      |
| `kai`    | Buyer data, including Licitación                                              |
| `bob`    | Supplier data, including Oferta and its reference to the published Licitación |

Pin `search_path` to `public` for app, migration and test connections. Keep agent schemas explicit. Scope private data to the authorized account and parent. Use composite foreign keys where a child must belong to the same conversation as its parent.

- Match English identifiers to glossary terms. Enforce closed values with database checks, natural uniqueness with constraints, and direct relationships with indexed foreign keys. Specify and justify delete behavior. Avoid duplicate links and redundant ancestor references.
- Add creation timestamps and track updates for mutable rows. Only add fields with a reader and writer. Define retention before adding deletion.
- Validate versioned JSONB with the matching Zod schema. Migrate stored documents when changing versions. Preserve the database triggers and server checks for published tenders and submitted offers in [ADR 0018](../../../docs/adr/0018-tender-and-offer-parts-and-publishing-rules.md).

Check migration numbers across active branches. Run `npm run db:generate` for schema changes and review the SQL and metadata in [drizzle](../../../drizzle/). Add a forward migration for data changes or corrections. Never edit applied migrations. Keep transitions compatible and require an approved recovery path before destructive changes. Use `npm run db:migrate` on an isolated local database and `npm run test:postgres` to verify constraints. Never run manual DDL on a deployed environment.
