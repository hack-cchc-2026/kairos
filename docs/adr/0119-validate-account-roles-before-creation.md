# Reject invalid roles before account creation

2026-12-20. [#115](https://github.com/kairos-engineering/bob-platform/issues/115). Extends [0010](0010-two-agents-selected-by-account-role.md) and [0090](0090-hosted-demo-has-two-operator-provisioned-accounts.md).

Local registration accepted an arbitrary role until the database constraint rejected the insert. The failed query could include the submitted email in server diagnostics.

Better Auth now validates the role with the shared Zod enum at the input boundary. A missing or invalid role returns HTTP 400 without creating an account or starting a session. The database constraint and the prohibition on role changes still apply. Hosted registration remains closed. Operator provisioning needs no changes.
