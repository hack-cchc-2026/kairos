# One PostgreSQL schema per agent

_Accepted 2026-12-19. Extends [0010](0010-two-agents-selected-by-account-role.md) and [0011](0011-published-format-is-immutable.md)._

Each agent owns a PostgreSQL schema for the data it produces: `kai` holds `tenders` and `bob` holds `offers`. An Oferta references its Licitación across schemas, from `bob.offers` to `kai.tenders`. A new table that belongs to one agent goes in that agent's schema.

The tables the engine uses for both agents stay in `public`: accounts and sessions, account notes, conversations, runs, messages, attachments with their pages, and drafts. A conversation is not owned by an agent. The server picks the agent from the account role on every request, and both agents run the same engine over the same rows.

The schema shows in the database which agent owns a table. It also lets access be granted per agent if the agents ever connect with separate database roles.

## Considered options

- Both tables in `public`, told apart by name. Rejected: ownership would live only in the application code.
- A copy of the engine tables in each agent's schema. Rejected: the tables and the engine queries would be duplicated for data that has the same shape for both agents.
