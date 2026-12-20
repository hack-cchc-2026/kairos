# Profile boundary

_Accepted 2026-12-18 for the standalone scaffold._

Deep Agents runs behind a server adapter. A static profile supplies instructions and typed tools. A per-turn allowlist constrains model requests and tool dispatch. The test model and the live adapter share the application boundary. Adding a read-only capability requires no UI migration. External writes need a separate authorization and retry design.
