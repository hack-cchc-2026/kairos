# The hosted demo has two accounts that an operator provisions

_Accepted 2026-12-19 for [#78](https://github.com/kairos-engineering/bob-platform/issues/78). Narrows [0030](0030-organizations-own-tenders-and-offers.md) and [0035](0035-production-on-railway.md) until organizations ship. Keeps the account role of [0010](0010-two-agents-selected-by-account-role.md) for now._

The deployed demo still lets any visitor register and choose a role. 0035 says nobody signs up and an operator creates accounts with 0030's script, but that script creates organizations, and the deployed schema still picks the agent from `user.role`. The demo cannot wait for that migration. This record closes registration now and provisions the demo's accounts on the current schema.

**Two accounts in total.** The hosted demo has one buyer account, `kai@demo.example.com`, which works with KAI, and one supplier account, `bob@demo.example.com`, which works with Bob. The addresses are synthetic and fixed. No other account is created for the demo.

**Registration closes outside loopback.** `src/auth.ts` sets `emailAndPassword.disableSignUp` unless `BETTER_AUTH_URL` names a loopback host: `localhost`, `127.0.0.1` or `[::1]`. A missing or invalid URL closes it. The server reads the setting once at startup, so no endpoint, header or request field can open it. The disabled route refuses every call, server calls included. On loopback, registration stays open for the local demo, `npm run smoke` and `npm run e2e`, which create throwaway accounts. The login page reads the same rule on each request and shows **Crear cuenta** only when registration is open. Elsewhere it shows only **Iniciar sesión**.

**An operator script creates the pair.** `scripts/provision-demo-accounts.ts` creates both accounts with the calls the sign-up route makes, through `auth.$context`: `password.hash`, `internalAdapter.createUser` with the role, and `internalAdapter.linkAccount`. Both accounts are written in one transaction, so a failure leaves neither. The script writes nothing when either address already exists: it never resets a password and never gives a role to an existing account. Each run generates one independent password per account from 24 random bytes. Only Better Auth's hash is stored. The passwords appear once, as JSON on the script's standard output, and the script refuses to write them to a terminal. The operator redirects the output to a private file. Nothing is logged.

**The Better Auth adapter runs transactions.** The Drizzle adapter turns transactions on, so the script's pair and each sign-up commit their user and credential together.

Out of scope: removing accounts that registered before this change, password reset, more accounts and organizations. 0030's script replaces this one when organizations ship.

## Considered options

- Implement 0030 first. Rejected for the demo: dropping `owner_id` and `user.role` is destructive and needs an approved recovery path before it runs on a deployed database.
- A switch in an environment variable that opens registration. Rejected: a forgotten variable would open a hosted deployment. Loopback is a property of the configured origin, and anything else fails closed.
- Decide per request from the `Host` header. Rejected: a client controls that header.
- Close registration everywhere and create E2E and smoke accounts through the script. Rejected for now: the local suites create many throwaway accounts of both roles in parallel, and 0030 already plans to move them to its script.
- Insert rows directly into `user` and `account`. Rejected: the script would have to copy Better Auth's hashing and field defaults.

## Consequences

- An operator runs the script once against the demo's database and keeps the file. A lost password needs a later decision: the script refuses to reset it.
- A hosted deployment with `BETTER_AUTH_URL` pointing at a loopback host would open registration. That origin also breaks sign-in from any other host, so the misconfiguration shows at once.
- Accounts created before this change remain. Deleting them is a separate operator decision.
- The README stops describing registration as the way into a hosted demo.
