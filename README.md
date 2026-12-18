# bob-agent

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

## Specialize a new agent

1. Branch from a passing scaffold. Write a failing test for one concrete request. Include the missing-data case. Use synthetic inputs.
2. Describe the job, expected output and uncertainty rules in [instructions.md](src/profile/instructions.md). The server loads this file on startup. Keep it in the deployment.
3. Add Zod schemas in [schemas.ts](src/profile/schemas.ts). Register only the tools needed in [tools.ts](src/profile/tools.ts). See [the provider integration test](tests/provider.test.ts) for a working example. The runtime injects the abort signal and validates input and output. Keep tools read-only or deterministic. Do not accept user or conversation IDs from model arguments.
4. Keep the public shell, auth, persistence and messaging independent of the profile. The base tools read authorized pages, cite exact fragments and stage text drafts. The UI streams activity and visible text. The server checks quotes and commits the reply and draft together.
5. Run the checks below. Set `AGENT_MODE=live`, `OPENAI_API_KEY` and a tool-capable `OPENAI_MODEL` on the server and restart to exercise the actual profile. An optional server-only `OPENAI_BASE_URL` selects a trusted compatible endpoint. Model calls can cost money and send messages, drafts and selected document text to the provider. The simulator does not execute profile instructions.

## Verify

- `npm run check` runs strict types, lint, Vitest and the production build. `npm run coverage` reports V8 coverage for unit and adapter tests.
- `npm run smoke` expects a running app in demo mode and an isolated database. It creates two accounts, verifies authorization, retries a duplicate request and rejects a stale draft.
- `npx playwright install chromium` then `npm run e2e` runs browser tests against the same demo. To use installed Chrome set `BROWSER_CHANNEL=chrome`. Tests create temporary users and conversations in your test database.
- `npm run db:generate` produces reviewable SQL after a schema change. Better Auth tables were generated with the matching auth CLI. Keep the auth schema, adapter and migrations in sync.

## Scope

Intended for local development or a restricted demo. The app enables registration and has no email delivery, account recovery, public spending quotas, retention job or background worker. Restrict access before enabling a paid model. Use synthetic material. Files are limited to three per turn, 5 MiB each, 50 PDF pages and 250,000 extracted characters each. Only extracted text persists. No OCR, embeddings or vector service is required.

Live turns include up to eight prior completed exchanges, the current draft and the available file index. Explicit model/tool budgets apply per turn. Requests time out after 90 seconds. Lost connections can leave an uncertain provider charge. Reload to check saved state before resubmitting. A retry with a new request ID is a new turn.

See [architecture decisions](DECISIONS.md).
