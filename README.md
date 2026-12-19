# Kairos

Repositorio del equipo **Kairos** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para el desarrollo del proyecto

---

## bob-agent

A neutral TypeScript agent scaffold. The public page has only the name and an entry link. Better Auth handles email/password accounts. Each user has private conversations, files and versioned text drafts. The UI uses the neutral shadcn/ui preset.

## Run locally

Use Node 24 or 26, npm and PostgreSQL 17 or later. Start with an empty database. For Docker Compose, create a local configuration once from the repository root.

```sh
npm ci
test ! -e .env && node --input-type=module <<'JS'
import {randomBytes} from "node:crypto"
import {readFileSync,writeFileSync} from "node:fs"
const password=randomBytes(24).toString("hex")
const env=readFileSync(".env.example","utf8")
  .replaceAll("replace_with_random_hex",password)
  .replace("BETTER_AUTH_SECRET=", "BETTER_AUTH_SECRET="+randomBytes(32).toString("hex"))
writeFileSync(".env",env,{flag:"wx",mode:0o600})
JS
docker compose up -d --wait db
npm run db:migrate
npm run dev
```

With an existing PostgreSQL server, skip Compose and set `DATABASE_URL` in the generated file before migrating. Open [localhost:3000](http://localhost:3000). Use the exact origin in `BETTER_AUTH_URL` for registration and turn requests. Choose **Iniciar sesión → Crear cuenta**. Use a new test account. Never commit credentials, real user content or production files.

The default `AGENT_MODE=demo` runs a deterministic simulator. Attach a UTF-8 TXT or a PDF with a text layer and send “Prepará un borrador”. The simulator quotes the first page of the latest attachment, stages a draft, and appends later requests to it. Open the page reference, edit and save the draft, then reload. Each conversation has one active draft and a history of revisions in the database.

## Memory

Run `npm run db:migrate` when updating an existing installation. Each conversation keeps its history. Starting with the tenth successful exchange, older messages contribute excerpts to a rolling summary that stays in that conversation. The most recent eight completed exchanges stay verbatim. A summary may omit details. Open the original messages to check them.

Open **Conversaciones → Memoria** to view the summary and enter preferences for your account. Turn on **Usar en todos mis chats** and choose **Guardar memoria**. Only enabled notes are sent to the live model in future turns. Disable and save to pause sharing. Choose **Borrar memoria** and save to delete the stored preferences. Earlier replies remain in their conversations. Demo mode stores preferences and builds summaries without sending either to a model.

See the [glossary](GLOSSARY.md), [interface guide](DESIGN.md) and [changelog](CHANGELOG.md).

## Application API

Hono runs inside the Next.js Node.js process. The [application router](src/server/api.ts) handles conversations, turns, revisions and memory. The [chat client](src/app/chat/network.ts) infers its routes and JSON contracts from that router. Keep Better Auth on its dedicated Next.js route.

Register private endpoints with `signedIn` and add `owned` before accessing a conversation. Use `jsonBody` with the shared Zod schema for JSON writes. Pass the original request through for multipart turns so the server can validate uploads and stream the reply. Run `npm test` for the router and client contracts.

## Specialize a new agent

1. Branch from a passing scaffold. Write a failing test for one concrete request. Include the missing-data case. Use synthetic inputs.
2. Describe the job, expected output and uncertainty rules in [instructions.md](src/profile/instructions.md). The server loads this file on startup. Keep it in the deployment.
3. Add Zod schemas in [schemas.ts](src/profile/schemas.ts). Register only the tools needed in [tools.ts](src/profile/tools.ts). See [the provider integration test](tests/provider.test.ts) for a working example. The runtime injects the abort signal and validates input and output. Keep tools read-only or deterministic. Do not accept user or conversation IDs from model arguments.
4. Keep the public shell, auth, persistence and messaging independent of the profile. The base tools read authorized pages, cite exact fragments and stage text drafts. The UI streams activity and visible text. The server checks quotes and commits the reply and draft together.
5. Run the checks below. Set `AGENT_MODE=live`, `OPENAI_API_KEY` and a tool-capable `OPENAI_MODEL` on the server and restart to exercise the actual profile. An optional server-only `OPENAI_BASE_URL` selects a trusted compatible endpoint. Model calls can cost money and send messages, drafts and selected document text to the provider. The simulator does not execute profile instructions.

## Configure profile limits

Set only the overrides you need in the server-side [profile](src/profile/index.ts). The example below sets a three-minute timeout (180000 milliseconds). Replace `limits: defineLimits()` with the following property, then rebuild or restart the app.

```ts
limits: defineLimits({
  maxPdfPages: 80,
  maxReadChars: 12000,
  maxToolCalls: 100,
  maxModelCalls: 30,
  timeoutMs: 180000,
}),
```

[defineLimits](src/profile/limits.ts) validates the profile when it loads. Use positive integers. Unknown keys and invalid values fail immediately. These settings apply to the deployed profile. The browser receives only the composer settings, and requests cannot override the server policy.

| Setting | Default | Scope |
| --- | ---: | --- |
| `maxFiles` | 3 | Attachments per turn |
| `maxFileMiB` | 5 | Size of each upload in MiB |
| `maxPdfPages` | 50 | Pages per PDF |
| `maxFileChars` | 250000 | Extracted characters per file |
| `maxMessageChars` | 8000 | User message length |
| `maxReadChars` | 8000 | Characters returned from one page per read |
| `maxModelCalls` | 6 | Model invocations per turn |
| `maxToolCalls` | 10 | Tool calls per turn, including reads, citations and draft edits |
| `timeoutMs` | 90000 | Milliseconds from admission to the saved deadline (90 seconds) |
| `maxOutputTokens` | 4096 | Requested output token cap per model call |

The multipart request cap is `maxFiles × maxFileMiB + 1` MiB, allowing 1 MiB for the message and form overhead. Deployment and provider limits still apply. The database and cancellation signal share one deadline. A page may require multiple reads. Raising a budget can increase cost and does not guarantee full document coverage.

## Inspect a turn in PostHog

Set `POSTHOG_REGION` to `us` or `eu` and `POSTHOG_PROJECT_TOKEN` to that project's `phc_…` token in the server environment. Restart Next.js. Leaving either unset disables tracing. Send a synthetic message and open **AI observability → Traces** in the same project. Find `bob.turn` by the run ID from the event stream.

Each new turn emits one trace. Demo emits a simulator span. Live mode adds a generation per model call and a span per allowed tool call. Inspect start times, latency, failures, tool names, model and available token counts. PostHog can estimate costs for recognized models. Trace delivery runs after the response, so a terminated process or a network failure can lose telemetry. Duplicate submissions reuse the original run.

The server uses the run ID as the event identity with person profiles disabled. It sends no account or conversation IDs, prompts, file contents, tool arguments, replies, memory or exception text. Keep model and tool names free of user data. The server SDK enables privacy mode. No browser recorder is installed.

## Verify

- `npm run check` runs strict types, lint, Vitest and the production build. `npm run coverage` reports V8 coverage for unit and adapter tests.
- `npm run smoke` expects a running app in demo mode and an isolated database. It creates two accounts, verifies authorization, retries a duplicate request and rejects a stale draft.
- `npx playwright install chromium` then `npm run e2e` runs browser tests against the same demo. To use installed Chrome set `BROWSER_CHANNEL=chrome`. Tests create temporary users and conversations in your test database.
- `npm run db:generate` produces reviewable SQL after a schema change. Better Auth tables were generated with the matching auth CLI. Keep the auth schema, adapter and migrations in sync.

## Scope

Intended for local development or a restricted demo. The app enables registration and has no email delivery, account recovery, public spending quotas, retention job or background worker. Restrict access before enabling a paid model. Use synthetic material. By default, files are limited to three per turn, 5 MiB each, 50 PDF pages and 250,000 extracted characters each. Only extracted text persists. No OCR, embeddings or vector service is required.

Live turns include up to eight prior completed exchanges, older excerpts, enabled preferences, the current draft and the available file index. Explicit model/tool budgets apply per turn. The default turn timeout is 90 seconds. Lost connections can leave an uncertain provider charge. Reload to check saved state before resubmitting. A retry with a new request ID is a new turn.

See [architecture decisions](DECISIONS.md).
