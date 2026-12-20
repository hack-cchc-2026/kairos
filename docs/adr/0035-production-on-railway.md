# Production runs on Railway with manual deploys

_Accepted 2026-12-19. Extends [0006](0006-posthog-traces-for-agent-turns.md), [0007](0007-hono-api-inside-nextjs.md), [0009](0009-limits-per-profile.md) and [0015](0015-one-postgresql-schema-per-agent.md)._

Nothing in the repository says where the platform runs, how a version reaches it or how its database is recovered. The README describes a setup for local development or a restricted demo. Bob Platform runs on Railway, in one environment, with its infrastructure declared in TypeScript next to the code. This record holds the decision. The implementation comes in later PRs.

**What runs.** One Railway project has one environment, `production`, which we iterate on. There is no staging. The environment has two services, with one instance each:

- `web` runs `next start`: Next.js with Hono, Better Auth, KAI and Bob in one process, as 0007 decided.
- A PostgreSQL service holds the three schemas of 0015: `public`, `kai` and `bob`. It has no public access, so it has no TCP proxy and no `DATABASE_PUBLIC_URL`. Only the private network reaches it.

With one instance, Better Auth's rate-limit counters stay in one place. They live in process memory, since `src/auth.ts` sets no `secondaryStorage`. A second replica and Railway's PostgreSQL high availability wait for an availability objective, which is not decided yet.

**One source of truth per resource.** `.railway/railway.ts` uses Railway's TypeScript infrastructure as code from the `railway` package. It declares the services, the database instance, the domains and the references between services, such as `web`'s `DATABASE_URL` taken from the database. It also declares the deploy settings: build and start commands, pre-deploy command, healthcheck, replicas and draining time. `railway config plan` shows what a change would do to `production`, and `railway config apply` applies it after confirmation. Drizzle defines the schemas, tables, constraints and triggers in `src/server/schema.ts`, `src/server/auth-schema.ts` and the migrations in `drizzle/`.

Secrets such as `BETTER_AUTH_SECRET` and `OPENAI_API_KEY` live in Railway's variables. The file names each one with `preserve()` or a sealed generator and never holds its value. A plan that deletes or replaces the database or its volume is not applied.

**Manual deploys.** Merging to `main` deploys nothing. Railway deploys a service linked to a GitHub branch on every push unless its autodeploys are off, so `web` has them off. A person starts each deploy from a commit of `main`.

On every PR, CI runs the typecheck, the lint and CRAP limit of [0034](0034-clean-architecture-and-crap-limit.md), the unit tests, the PostgreSQL tests (`npm run test:postgres`) against an ephemeral database, and the build. CI holds no Railway credential: it never plans, applies or deploys, and never reaches `web` or its database.

`railway config plan` compares the file with the live environment, so it needs a project token for `production`, and Railway has no read-only token: the same secret could apply or deploy. The person who deploys runs the plan by hand, reads it and applies it before starting the deploy.

**Migrations run before the version goes live.** `npm run db:migrate` is the pre-deploy command of `web`. Railway runs it after the build and before the new version takes traffic, in a separate container with the service's variables and the private network. If it fails, Railway does not retry it, the deploy stops and the previous version keeps serving.

That previous version also serves while the migration runs and until the new version passes its healthcheck, and a rollback returns to it. Each migration therefore works with the previous version of the app: a column is added before code reads it and dropped only after no deployed version reads it. A deploy never recreates the database. Only migrations change it, and a destructive one still needs an approved recovery path before it runs.

**Recovery.** The database has point-in-time recovery and Railway's scheduled volume backups. Point-in-time recovery archives WAL to a Railway bucket and covers about four weeks, counted from its first base backup, so it is on before the first real data arrives. A point-in-time restore, like a backup restored into a new service, creates a new database service and leaves the original untouched. The app moves to the copy when `.railway/railway.ts` points `DATABASE_URL` at it and the change is applied.

The restore is rehearsed before the platform opens to users. The rehearsal restores into a new service, checks the data and records how long the restore took.

**What the engine needs from the network.** These are Railway's edge limits, checked against the engine on `main`:

- A Turno lasts up to 240 seconds from admission (`timeoutMs` in the KAI and Bob profiles), and its reply streams over SSE in the same request (`src/server/turn.ts`, 0007). The edge closes a request after 5 minutes without data, and after 15 minutes in total while data flows. 240 seconds stays under the first limit even if no event is sent, and the upload, the extraction and the Turno together stay under the second. A profile timeout above 5 minutes would need the stream to send data while the model works.
- A request with attachments reaches 61 MiB: three files of 20 MiB plus 1 MiB, from `maxFiles × maxFileMiB + 1` in `src/server/turn.ts`. Railway documents no body size limit, but the body has to finish uploading within 5 minutes. For 61 MiB that takes about 1.7 Mbit/s. A slower upload is cut before admission, so no Turno starts and a retry is safe.
- `web` gets an HTTP health endpoint that answers 2xx without a session. Railway sends traffic to a new deployment only once its healthcheck passes, and the previous one keeps serving if it never does. The checks come from `healthcheck.railway.app`.
- `web` drains on shutdown. Once the new deployment is live, Railway sends SIGTERM to the previous one and SIGKILL after `RAILWAY_DEPLOYMENT_DRAINING_SECONDS`, which defaults to 0. With the default, every deploy cuts the Turnos in flight. On SIGTERM, `next start` stops taking connections and waits for requests in flight and for `after()` callbacks, where 0006's trace is sent. The file sets the draining time above the longest `timeoutMs` of any profile plus the time to save the reply and send its trace. Raising a profile's timeout under 0009 raises it too.

**Access and spend.** Nobody signs up. An operator creates accounts with the script of [0030](0030-organizations-own-tenders-and-offers.md). The model's spend stays bounded by `SPEND_CAP_USD` in `src/server/live.ts`. It sums `runs.cost_usd` over the whole database, so with one environment it caps all use of the platform. It is a Railway variable and defaults to 100 when unset.

**Not decided yet.**

- Our own domain or the one Railway generates. A generated domain stays out of `.railway/railway.ts`, and a custom one goes in it. `BETTER_AUTH_URL` follows the origin people use.
- The region.
- A monthly ceiling for infrastructure. Railway takes a soft and a hard limit in dollars per workspace (`railway usage limit set`).
- The objectives for maximum data loss and recovery time. The rehearsal gives the first measured restore time.

## Considered options

- Terraform. Rejected: it adds a tool, a language and a state file, while Railway's own infrastructure as code is TypeScript, like the repository, and plans against the environment itself.
- Staging and production. Rejected: we keep one environment and iterate on it, and CI validates each change before it is deployed.
- Deploy on merge to `main`. Rejected: a person decides when to deploy. A merge would run a migration on real data and drain the Turnos in flight with nobody watching.
- `railway config plan` in CI on every PR. Rejected: Railway has no read-only token, so CI would hold a secret that can apply and deploy to `production`.
- Only `railway.json` or `railway.toml`, Railway's Config as Code. Rejected: the file configures the build and deploy settings of one service, and leaves out the database, the domains, the variables and the references between services. Railway also deprecated it: new services cannot opt in, and Railway stops reading existing files on 2027-01-01.

## Consequences

- Without staging, a migration runs on real data for the first time in production. CI's PostgreSQL tests run it only on an ephemeral database with synthetic rows. A risky migration can first run against a backup restored into a new service. The data migrations of 0030, [0031](0031-items-criteria-and-prices-in-tables.md) and [0032](0032-history-of-tender-and-offer-writes.md) should land before the first deploy, while the database is empty. 0030 drops `owner_id` and `user.role`, which the current version reads, so after the first deploy it would break the rule that a migration works with the previous version.
- A deploy during a Turno waits for it within the draining time. A Turno cut anyway, by a crash or by a drain shorter than the Turno, stays `running` until its deadline. Until then its conversation answers 409 «Ya hay un turno en curso.», and the next admission marks it `timeout`. Its tokens never reach `runs.cost_usd`, so `SPEND_CAP_USD` undercounts by their cost, and its trace is lost, as 0006 allows. The implementation tests that a Turno in flight at SIGTERM completes and is saved.
- A change made in Railway's dashboard shows up as a difference in the next `railway config plan`, and `--detailed-exit-code` makes the plan exit with 2 when one is pending. The change is reconciled by copying it into the file, starting from `railway config pull`, or by applying the file to undo it. Enabling point-in-time recovery is such a change: it creates a bucket and archive variables, and the file declares them before the next apply, since an apply deletes resources the file omits. An apply also fails if the environment changed after its plan.
- A PR that changes `.railway/railway.ts` shows no plan in CI. Its reviewer reads the file, and the difference against `production` is first seen when the person who deploys runs `railway config plan`. A plan that shows something the PR did not intend stops the deploy.
- `db:migrate` runs `drizzle-kit`, a devDependency, with `drizzle.config.ts`, inside the built image. The image keeps development dependencies. Railpack prunes them only when `RAILPACK_PRUNE_DEPS` is set.
- A pre-deploy command has no time limit unless one is set, so a migration waiting on a lock holds the deploy until someone stops it.
- Better Auth reads the client IP from `x-forwarded-for`, and Railway documents `X-Real-IP`. Without an IP, Better Auth puts every client in one rate-limit bucket per path. The implementation checks which header reaches `web` and sets `advanced.ipAddress.ipAddressHeaders` if needed.
- When this is implemented, the README stops describing the platform as meant only for local development or a restricted demo, and documents how to deploy, migrate and restore.
- Glossary, updated with the implementation. Producción (`production`) appears: the one environment where the platform runs. The glossary today lists «Producción» as a word to avoid for Modo en vivo, and the two have to be told apart: Modo en vivo is how a Turno runs, locally or in Producción. Despliegue appears: a version of `web` that goes live after its migrations ran and its healthcheck passed. Turno keeps its meaning.
