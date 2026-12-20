# Two agents on one engine, selected by account role

_Accepted 2026-12-18. Extends [0003](0003-profile-boundary.md)._

The platform hosts two agents on the same engine. KAI works with Abastecimiento at a municipality and prepares a Licitación. Bob works with the Proveedor and prepares the Oferta for it. An account declares its role at sign-up, comprador (`buyer`) or proveedor (`supplier`), and the server picks the agent from that role: a buyer account cannot open Bob and a supplier account cannot open KAI. The repository was renamed from `bob-agent` to `bob-platform` to match.

The first delivery covers the whole bridge inside the platform, from the buyer preparing a Licitación to the supplier answering it, with no connection to Mercado Público. It starts from a Recompra: KAI takes the Licitación anterior of the same Comprador and asks only about what changes.

## Considered options

- One deployment per agent. Rejected because Bob has to read what KAI publishes, and both share accounts, conversations and the engine.
- Letting an account switch agents or hold both roles. Out of scope for the first delivery.
- Preparing a Licitación from scratch or from another buyer's tender. Out of scope for the first delivery.
