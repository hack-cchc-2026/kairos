# Each context follows clean architecture with a functional domain, and no backend function exceeds CRAP 12

_Accepted 2026-12-19. Extends [0007](0007-hono-api-inside-nextjs.md) and [0013](0013-domain-in-three-contexts.md)._

The domain rules depend on HTTP, and the stores mix decisions with persistence. `Rejected` in `src/tenders/rules.ts` extends `Problem` from `src/server/files`, which carries an HTTP status, so a rule of the Licitación picks between 403, 409 and 422. `src/offers/rules.ts` throws the same `Rejected`. Bob's tools throw it with a 422 too, and `refusing` in `src/profile/bob/tools.ts` drops the status before the model reads the refusal. `writeOfferPart` in `src/server/offer-store.ts` opens the transaction, locks the row, checks the revision of [0023](0023-offer-writes-build-on-the-stored-revision.md), applies the rules and writes through the shared `db`. The revision check therefore runs only against PostgreSQL. The unit tests replace whole modules with `vi.mock` because nothing receives its dependencies. Nothing limits the change risk of a function.

**Three layers per context.** Each context of 0013 (Plataforma, Preparación de licitaciones and Preparación de ofertas) is split into domain, application and adapters. Imports point inward: adapters import the application and the domain, the application imports the domain, and the domain imports neither.

- **Domain.** Types and pure functions. An aggregate is an immutable value plus the functions that return either its new state or the issues they found. States are discriminated unions: a Licitación is in borrador or publicada, and only the publicada variant carries `publishedAt`, as the database check on `kai.tenders` already requires. Aggregates are not classes. This is functional DDD, the style `src/tenders/rules.ts` and `src/offers/rules.ts` already follow. A refusal is a domain value with its issues and no HTTP status. Zod stays in the domain as the source of its types. No other framework enters it: no Hono, Next.js, Drizzle, Better Auth, model SDK or PostHog.
- **Application.** One use case per operation, such as writing a part of the Oferta or publishing the Licitación. It receives the authenticated actor from trusted context, never from the input. It declares the repository ports it needs, one per aggregate and only with the operations it calls, and it coordinates the transaction: load, decide in the domain, save.
- **Adapters.** Hono routes, agent tools, Drizzle repositories and provider clients. The route and the tool of one operation call the same use case. The route picks the HTTP status of a refusal and the tool shapes the reply to the model. Only repositories import Drizzle.

Dependencies are wired by hand at each entry point. There is no injection container, and neither `fp-ts` nor `Effect`.

**Imports between contexts.** Preparación de ofertas imports from Preparación de licitaciones only the published contract: the public Licitación, its type and its schema. Preparación de licitaciones never imports from Preparación de ofertas, because Bob conforms to what KAI publishes and has no say in it (0013). What both contexts mean the same way lives in a shared kernel under `src/shared` that imports neither: the Pendiente, the APU with its Insumos, and the issue a rule reports. Today `src/offers/rules.ts` takes `findPending`, `Rejected` and `spanish` from `src/tenders/rules.ts`, `src/offers/schema.ts` takes `apuOf`, `pendingOf` and the scalar schemas from `src/tenders/schema.ts`, and `src/offers/pricing.ts` computes with `src/tenders/apu.ts`. Those move to the shared kernel.

**Still one monolith.** 0007 holds: one Next.js process and one deployment. Use cases reach data through repositories in the same process, not through services over the network.

**Tests per layer.** The unit suite covers domain functions and use cases, with in-memory repositories that implement the same ports. The PostgreSQL suite (`npm run test:postgres`) covers the Drizzle repositories.

**CRAP at most 12 on the backend.** For each function, `CRAP = comp² × (1 − cov)³ + comp`, where `comp` is its cyclomatic complexity and `cov` is the fraction of it, from 0 to 1, that the tests run. The backend is every file under `src` except `src/app` and `src/components`. The frontend stays outside the limit.

| Function coverage | Maximum complexity |
| ----------------: | -----------------: |
|              100% |                 12 |
|               80% |                 11 |
|               50% |                  6 |
|                0% |                  3 |

Coverage adds the unit suite and the PostgreSQL suite, and the report lists every backend file, so a file no test loads counts as 0% instead of dropping out. Today `npm run coverage` runs only the unit suite, and Vitest reports only the files a test loads: a store either shows 0% or does not appear. CI blocks a change when any backend function scores above 12. Nobody lowers the threshold or excludes code to pass.

**Oxlint replaces ESLint.** The configuration starts from EDA's (`.oxlintrc.json` in `kairos-engineering/EDA_app`) and keeps its own baseline of findings, which can only go down. Restricted imports per layer enforce the dependency rule, for example Drizzle outside a repository or Hono in the domain. ESLint and `eslint-config-next` leave once Oxlint is verified to cover the Next.js rules.

**No domain events yet.** A domain event is adopted when something consumes it.

## Considered options

- Object-oriented DDD, with aggregates as classes. Rejected the same day in favor of the functional variant, which is how the code already works: pure rules, Zod schemas and inferred types.
- The current layout, with rules in each context and stores under `src/server`. Rejected because the rules depend on HTTP errors and the stores mix decisions with persistence. Those decisions cannot be covered without a database, so the limit cannot be met.
- Repositories without ports, imported by the use cases. Rejected because without an in-memory double the unit suite cannot cover the use cases.
- One microservice per agent. The reasons 0007 and [0010](0010-two-agents-selected-by-account-role.md) give against a separate backend and a deployment per agent still hold.

## Consequences

- No file moves with this decision. The move starts after KAI's `entrega-1` reaches `main`.
- The repository skills that link paths, such as bob-backend, bob-database and bob-testing, change with the move. bob-testing asks today for CRAP below 12 on new and modified functions, TSX included. It is rewritten to state this limit and its scope.
- The project needs a tool that computes CRAP, and none is installed. `npm run coverage` also has to merge the PostgreSQL suite and list every backend file. The repository has no CI workflow yet, so the gate arrives with one.
- The functions above 12 in the first baseline are listed and fixed in their own PRs.
- The behavior of [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and 0023 does not change. The publishing, sending and revision checks move into the domain, and the row lock stays inside the transaction the use case opens.
- Glossary terms, added with the implementation: **Agregado**, already used by 0013, gets the definition above. **Caso de uso**, **Puerto** and **Repositorio** are new, and Repositorio replaces "store" in code and skills. **Rechazo** names the refusal the domain returns, with no HTTP status, where `Rejected` stands today.
