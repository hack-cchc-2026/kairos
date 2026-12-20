# bob-platform

A TypeScript platform that hosts two agents on one engine. KAI works with the procurement unit of a municipality and prepares a tender. Bob works with the supplier and prepares the offer. Each account has a role, buyer (Comprador) or supplier (Proveedor), and the server assigns KAI to buyers and Bob to suppliers. The public page introduces Kai/Bob by KAIROS with a pixel art story. Visitors can sign in at any point. Better Auth handles email/password accounts. Each user has private conversations, files and versioned documents in Univer Docs. The UI uses the neutral shadcn/ui preset.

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

With an existing PostgreSQL server, skip Compose and set `DATABASE_URL` in the generated file before migrating. Open [localhost:3000](http://localhost:3000). Use the exact origin in `BETTER_AUTH_URL` for registration and turn requests. Registration opens only when that origin is `localhost`, `127.0.0.1` or `[::1]`, so the local demo, `npm run smoke` and `npm run e2e` keep creating accounts. On the public page, choose **Crear cuenta** in the sign-in card and a **Tipo de cuenta**. Use a new test account. The role cannot change after registration. Run `npm run db:migrate` after updating: existing accounts become buyers. Never commit credentials, real user content or production files.

After login, **Mis licitaciones** opens even when the account has no projects. Buyers open the left menu and choose **Nueva licitación**. Suppliers can prepare an offer under **Disponibles para postular** or choose **Licitaciones** in the same menu to filter the catalog. Open **Actividad** in the left plan to see saved changes. **Progreso** only appears during a reply.

For a supplier-only local demo, `npm run db:seed` publishes an example Licitación owned by a synthetic buyer and `npm run db:seed:company -- <email>` loads the example Ficha de empresa, a synthetic builder, into a supplier account. Open **Licitaciones**, choose the tender with **Preparar oferta** and wait for Bob’s assessment.

To exercise delivery on the example tender, send «Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un». In **Oferta**, complete and save the deadline, acceptance of the bases and safety plan. Confirm prices and choose **Pedir ambas revisiones**. A negative answer on the bases produces an admissibility finding in demo mode. Read both private reports, acknowledge admissibility findings and choose **Enviar oferta**. Only the buyer who owns that tender can read the submission under **Ofertas recibidas**. Run `npm run e2e -- e2e/delivery.spec.ts` for a local two-account example.

The default `AGENT_MODE=demo` runs a deterministic simulator that prefixes its replies with the agent's name. Attach a UTF-8 TXT or a PDF with a text layer and send “Prepará un borrador”. The simulator quotes the first page of the latest attachment, stages a draft, and appends later requests to it. Open the page reference, then select **Borrador**. Edit the document in Univer Docs. When you pause, the workspace saves a version automatically. Reload once the chat is available again to check the saved version. Each conversation has one active draft and a history of revisions in the database.

With a buyer account, KAI's simulator also rebuilds a Ficha. Run `npx tsx scripts/previous-tender-pdfs.ts /tmp/previous-tender-pdfs` to write the four synthetic PDFs of the demo case outside the repository. Send three of them with “Recompra de la licitación 2345-96-LR26.”, send the fourth in a second message, then open **Ficha**. The simulator registers the need with `registerNeed` and calls `reconstructTender` as the history-analyst with the data it reads from each labelled statement of the PDFs. That labelled reconstruction is separate from the guided Recompra. To open the editable interview, send “Prepara una versión editable de la limpieza de quebradas 121-4-LR25”. Attach documents that state that code and answer the first question. Open **Ficha** to edit passages and stretch lengths, compare the originals, and save or reject proposals. The editor turns extracted text into passages and reads rows such as `Tramo B | 450 m`. It does not reproduce the PDF layout and keeps other tables as editable text. It approves no legal content and publishes nothing. A person checks the law, timing, evidence and wording before adopting a change.

Open **Ficha → Revisión final** to review the saved Bases and Anexos and edit the new Presupuesto disponible. Use **Guardar monto** to save an edit. Select the checkbox and choose **Confirmar monto**. A change to the ceiling requires confirmation again. **Publicar Licitación** is a separate action on this platform. See [the K5 regression](docs/adr/0038-final-budget-confirmation.md).

### Compare previous offers

KAI compares the supply prices of a Recompra against the offers of the previous process. In a new buyer chat, register the Recompra first, for example with «Recompra de la licitación 123-1-LR25.». Then attach a UTF-8 `apu.txt` and the offers, up to three files per turn, and send «Revisa los precios de la mano de obra».

`apu.txt` names the process, the authorized bidder and filename pairs, and the supplies to price. Filenames must be unique.

```json
{
  "process": "123-1-LR25",
  "authorized": [{ "bidder": "A", "file": "A.txt" }],
  "supplies": [
    {
      "id": "jornal",
      "family": "mano de obra",
      "specification": "ayudante",
      "unit": "jornada",
      "scope": "8 h",
      "conditions": "día"
    }
  ]
}
```

Each offer is one JSON object per page. A TXT is a single page, and a PDF page must hold only the object. Free-form quotations are not parsed. This `A.txt` quotes the supply above:

```json
{
  "process": "123-1-LR25",
  "bidder": "A",
  "date": "2026-05-07",
  "quotes": [
    {
      "family": "mano de obra",
      "specification": "ayudante",
      "unit": "jornada",
      "scope": "8 h",
      "conditions": "día",
      "amount": 42000
    }
  ]
}
```

Send `APU precio jornal 42000` to confirm a price, or change the number to correct it. Use integer pesos without separators. For an APU, add recipes for existing Partidas and link each supply through `use.itemId`. A supplied rate is consumption per Partida unit. Without one, the estimator looks for historical usage on a comparable row. To compare against the budget, list under `budgetScope` the Partidas the available amount covers, or leave it out when the coverage is unknown. [ADR 0039](docs/adr/0039-buyer-price-evidence.md) records the matching rules.

In live mode, the optional server-only `KAI_PRICE_CATALOG_URL` points to an HTTPS JSON array of public prices. Each entry has the five comparison fields of `A.txt`, an `amount` in CLP and a public `url`. KAI downloads it only when no previous offer matches a supply. The request carries no data from the draft. KAI matches locally, dates the lookup in Chile and leaves unsupported prices pending. Demo mode uses two simulated fence references instead.

## Hosted demo accounts

Any other origin closes registration, a missing one included, and the login page offers only **Iniciar sesión** ([ADR 0090](docs/adr/0090-hosted-demo-has-two-operator-provisioned-accounts.md)). An operator creates the demo's only two accounts, `kai@demo.example.com` as the buyer who works with KAI and `bob@demo.example.com` as the supplier who works with Bob. Run the script with the deployment's `DATABASE_URL` and `BETTER_AUTH_URL` after migrating:

```sh
(set -o noclobber; umask 077; node --import tsx scripts/provision-demo-accounts.ts > "$HOME/bob-demo-accounts.json")
```

The script writes both accounts in one transaction and prints a generated password for each once, as JSON. It refuses to print to a terminal, and `noclobber` keeps a rerun from truncating an existing file. Keep the file outside the repository and share each password privately. If either address already exists, the script stops without changes: it never resets a password or changes a role.

### Rehearse delivery with both accounts

Use separate browser profiles. To receive an offer for a tender just published in KAI, select **that exact ID** in Bob’s Licitaciones and clear the region filter if needed. To rehearse independently of drafting, run `npm run db:seed -- kai@demo.example.com` with the provisioned buyer on the demo database. Select the printed ID marked **demo de entrega**. Repeating the command returns the same tender. It never transfers a previous publication. The older supplier-only example belongs to another buyer.

Make sure the supplier has a Ficha de empresa. Use the synthetic company only on a fresh demo account. An existing Oferta reopens for that supplier and tender, including after submission. Reserve a separate publication for each new live send.

Before presenting, check the active Railway deployment against the reviewed main commit. Follow [the manual release procedure](docs/adr/0035-production-on-railway.md). A merge alone does not deploy. On an isolated local demo, run `npm run e2e -- e2e/las-condes-journey.spec.ts --workers=1` to check the full route from four PDFs to the buyer’s receipt. This uses the simulator. A live rehearsal costs money and needs a separate budget.

In **Revisión final**, download the saved Bases and Anexos as Word. In **Oferta**, complete each experience start date, supply the representative’s own RUT and read the declarations. Save changes before confirming prices. Request both reviews again after any edit. Only the supplier can acknowledge findings and send. Check the same submission under **Ofertas recibidas**.

## Talk to KAI or Bob

Open an existing conversation to work with its files and history. Choose **Hablar con KAI** as a buyer or **Hablar con Bob** as a supplier. The `/voz` shortcut opens a new conversation with the microphone off and requires sign-in.

One click starts the call. Allow microphone access if your browser asks. Choose **Cancelar** to stop connecting.

Voice requires Web Locks to prevent two chats from listening at once. Hiding the tab ends the call. If another visible window is listening, end that call before starting a new one. Typed turns pause listening.

With Realtime Mini, you can interrupt, ask «¿Cómo vas?» during a long task or add another instruction. The voice agent can explain the latest activity in its own words. Common greetings and brief progress questions stay in the call. Other requests wait in order until the preceding answer reaches the chat. Ending the call discards unsent instructions. The agent can take the same actions as when you type. Text and attachments waiting in the composer stay unsent. Choose **Terminar** to stop listening and playback. Ending voice does not undo a request already sent.

After switching accounts in another tab, reopen the chat before starting voice or sending the first message. If a tab has lost access to its conversation, choose **Abrir un chat nuevo** to start separately. A stale bookmark returns to **Mis licitaciones**.

The chat stores each work request and the complete reply. ElevenLabs processes microphone audio, activity labels and a short extract of the saved answer. Mini decides how to explain the result in one or two sentences. That reply may contain excerpts from your documents. If playback fails, read the reply in chat before repeating a request.

### Configure speech

Run `npm run db:migrate` before starting the updated server. Migration 0015 records the first speech request for each saved reply. Each saved reply can supply one voice response. See [ADR 0178](docs/adr/0178-voice-during-a-turn.md).

Set `ELEVENLABS_API_KEY` on the server with permission to sign private conversations. Configure `ELEVENLABS_REALTIME_AGENT_ID` for Bob and `ELEVENLABS_KAI_REALTIME_AGENT_ID` for KAI using distinct private agents. Match the [Bob](agent_configs/bob.json) and [KAI](agent_configs/kai.json) profiles. Check them with `node --test tests/voice-profile.mjs` using those environment variables.

Leaving both IDs empty keeps Scribe Realtime and speech synthesis. This mode mutes the microphone during work and playback and requires access to both voices. Older clients also use this mode. Use HTTPS outside local development. Review speech retention and set a provider budget before rollout. ElevenLabs charges for speech separately from the chat model, including in demo mode.

See [ADR 0107](docs/adr/0107-one-conversation-for-speech-and-text.md) for how both input methods share a turn.

## Memory

Run `npm run db:migrate` when updating an existing installation. Each conversation keeps its history. Starting with the tenth successful exchange, older messages contribute excerpts to a rolling summary that stays in that conversation. The most recent eight completed exchanges stay verbatim. A summary may omit details. Open the original messages to check them.

Open **Conversaciones → Memoria** to view the summary and enter preferences for your account. Turn on **Usar en todos mis chats** and choose **Guardar memoria**. Only enabled notes are sent to the live model in future turns. Disable and save to pause sharing. Choose **Borrar memoria** and save to delete the stored preferences. Earlier replies remain in their conversations. Demo mode stores preferences and builds summaries without sending either to a model.

See the [glossary](GLOSSARY.md), [interface guide](DESIGN.md) and [changelog](CHANGELOG.md).

## Application API

Hono runs inside the Next.js Node.js process. The [application router](src/server/api.ts) handles conversations, turns, revisions and memory. The [chat client](src/app/chat/network.ts) infers its routes and JSON contracts from that router. Keep Better Auth on its dedicated Next.js route.

Register private endpoints with `signedIn` and add `owned` before accessing a conversation. Use `jsonBody` with the shared Zod schema for JSON writes. Pass the original request through for multipart turns so the server can validate uploads and stream the reply. Run `npm test` for the router and client contracts.

## Agents and subagents

[src/shared/agents.ts](src/shared/agents.ts) maps each role to its agent and lists the fixed subagent names. Each agent has a profile folder, [kai](src/profile/kai/) and [bob](src/profile/bob/), with its instructions, tools, subagents and limits. The registry in [src/profile/index.ts](src/profile/index.ts) validates every profile when the server starts.

KAI and Bob are the only ones that talk to the person. Both can read pages (`readPages`), search them (`searchPages`) and cite exact fragments (`cite`). They can also create a conversation document with `createDocument` or update the current version with `reviseDocument`. When a profile declares subagents, the agent also gets a `delegate` tool that accepts only those names. A subagent spec looks like this:

```ts
subagents: [
  {
    name: "history-analyst",
    description: "Rebuilds the previous tender from its PDFs",
    instructions: "…",
    tools: ["readPages", "searchPages", "cite", recordFindings],
    limits: defineSubagentLimits({ maxModelCalls: 8, maxToolCalls: 20 }),
  },
],
```

A subagent lists engine tools by name and its own tools as `defineTool` values. The server offers it only that list and fails the turn if it calls anything else, including `delegate`. Its final message goes back to the agent as the tool result and never to the person. Each tool receives `{ signal, caller, conversation, files }`. `caller` holds the agent and the subagent, or `null` when the agent calls it directly. `conversation` holds the conversation and its owner from the session, and `files` the turn's attachment pages. Use the caller for write permissions. Never accept user, conversation or subagent IDs from model arguments.

KAI's subagents share three tools from [src/profile/kai/tender.ts](src/profile/kai/tender.ts). KAI calls `registerNeed`, which creates the one draft Licitación of the conversation. `readTender` reads that draft, and `writeTender` replaces one part through the tender store, which refuses a part outside the caller's write scope and fails the turn. A subagent lists them like any own tool: `tools: ["readPages", readTender, writeTender]`. See [the subagent tests](tests/subagents.test.ts) for a working example. [ADR 0016](docs/adr/0016-subagents-run-behind-a-server-delegate-tool.md) records the design.

Keep the public shell, auth, persistence and messaging independent of the profiles. The UI streams activity and visible text. The server checks quotes and commits the reply and draft together.

## Live mode and spending cap

Set `AGENT_MODE=live`, `OPENAI_API_KEY`, a tool-capable `OPENAI_MODEL`, and its prices in USD per million tokens in `OPENAI_INPUT_USD_PER_MTOK` and `OPENAI_OUTPUT_USD_PER_MTOK`. Restart the server. Live mode refuses turns while any of these is missing. An optional server-only `OPENAI_BASE_URL` selects a trusted compatible endpoint. Both agents use the same model.

For `OPENAI_MODEL=gpt-6.3-astra`, KAI, Bob and their subagents use Responses with medium reasoning and `store: false` ([ADR 0096](docs/adr/0096-astra-uses-responses-with-medium-reasoning.md)). Set both token rates from [OpenAI pricing](https://developers.openai.com/api/docs/pricing). The estimate uses one input and one output rate, so cache and long-context pricing can differ from the estimate.

`SPEND_CAP_USD` caps the total cost of all live turns in the database. It defaults to 100. Each run stores its tokens and cost, including failed runs. The server refuses a new turn once the cap is spent and checks the remaining budget before every model call, so the last call can exceed the cap by its own cost. Concurrent turns can also overshoot by the cost of their calls in flight. Model calls send messages, drafts and selected document text to the provider. The simulator does not execute profile instructions.

## Configure profile limits

Set only the overrides you need in each agent's profile, such as [KAI's](src/profile/kai/index.ts). The example below sets a three-minute timeout (180000 milliseconds). Edit the `limits` property, then rebuild or restart the app.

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

| Setting           | Default | KAI and Bob | Scope                                                                                         |
| ----------------- | ------: | ----------: | --------------------------------------------------------------------------------------------- |
| `maxFiles`        |       3 |           3 | Attachments per turn                                                                          |
| `maxFileMiB`      |       5 |          20 | Size of each upload in MiB                                                                    |
| `maxPdfPages`     |      50 |         200 | Pages per PDF                                                                                 |
| `maxFileChars`    |  250000 |     1000000 | Extracted characters per file                                                                 |
| `maxMessageChars` |    8000 |        8000 | User message length                                                                           |
| `maxReadChars`    |    8000 |        8000 | Characters returned from one page per read                                                    |
| `maxModelCalls`   |       6 |          12 | The agent's model invocations per turn                                                        |
| `maxToolCalls`    |      10 |          24 | The agent's tool calls per turn, including searches, reads, citations, drafts and delegations |
| `timeoutMs`       |   90000 |      240000 | Milliseconds from admission to the saved deadline                                             |
| `maxOutputTokens` |    4096 |        4096 | Requested output token cap per model call, subagents included                                 |

Each subagent has its own `maxModelCalls` and `maxToolCalls` per turn, set with `defineSubagentLimits`. Both default to 6 and 10. A subagent shares the turn deadline and the spending cap.

The multipart request cap is `maxFiles × maxFileMiB + 1` MiB, allowing 1 MiB for the message and form overhead. Deployment and provider limits still apply. The database and cancellation signal share one deadline. A page may require multiple reads. Raising a budget can increase cost and does not guarantee full document coverage.

## Private originals

Run `npm run db:migrate` before deploying, even for text-only installations. Migration 0014 adds a nullable digest. Leave `OBJECT_STORAGE_PROVIDER` empty to retain only extracted text. To keep new PDFs and TXT files, set it to `s3` and supply `BUCKET`, `ENDPOINT` (HTTPS), `REGION`, `ACCESS_KEY_ID` and `SECRET_ACCESS_KEY` as server-side references to a private bucket. Incomplete configuration blocks uploads. Keep read and write access limited to this app.

Buyers can open a retained PDF in **Antecedentes** and suppliers can open their own PDFs in **Mi oferta**. A citation links to the cited page. Use **Abrir en una pestaña nueva** or **Descargar original** if the browser cannot embed a PDF. The inline route, `GET /api/conversations/:id/originals/:attachmentId/view`, checks the same ownership and digest as the download and accepts only PDFs. See [ADR 0115](docs/adr/0115-view-original-pdfs.md).

When a buyer reuses a tender in KAI, select the PDF name in **Antecedentes** to open the retained original. The editable copy has its own entry. To process the file again, return to the source conversation. See [ADR 0184](docs/adr/0184-pdf-source-for-reused-tenders.md).

Use **Descargar original** in the message or choose **Volver a procesar** and send a new message. API clients can GET `/api/conversations/:id/originals/:attachmentId` or pass one `originalId` instead of `files` in a multipart turn. Both operations require ownership of that conversation. Reprocessing creates fresh evidence and can incur another OCR charge. A failed scan leaves archived files available without adding partial pages. Older text-only attachments have no download. Manually copied objects are never associated by filename.

There is no automatic retention or cleanup. A failed batch write or database transaction may leave unreferenced objects. Include the bucket in backup and retention planning. Test with a dedicated bucket and a local demo server using the same variables in both shells. Run `npm run e2e -- e2e/originals.spec.ts --workers=1`.

## Diagnose a failed scan

Look for the bracketed code in chat. An HTTP 200 can carry a failed stream event. Check its `code` and `runId` against `runs.error_code` or the PostHog trace and turn log (`error_code`). A request rejected before admission has no run and returns JSON. The server discards provider error bodies.

| Code | What to check |
| --- | --- |
| `OCR_CONFIG`, `OCR_BUDGET` | Live mode, Reducto key and page price, then the remaining spending cap. |
| `OCR_UPLOAD_HTTP_<status>`, `OCR_PARSE_HTTP_<status>` | HTTP status from the upload or parse endpoint. For 429 check rate limits before starting another turn. |
| `OCR_UPLOAD_NETWORK`, `OCR_PARSE_NETWORK` | Connectivity to the indicated endpoint. |
| `OCR_UPLOAD_RESPONSE`, `OCR_PARSE_RESPONSE` | JSON and expected response fields for the indicated stage. |
| `OCR_PAGE_COUNT`, `OCR_PAGE_INDEX`, `OCR_PAGE_EMPTY` | Page count, out-of-range page or a page with no readable text. |
| `OCR_TABLE`, `OCR_TEXT` | Table structure or extracted text validation. |
| `OCR_TIMEOUT`, `OCR_CANCELLED` | Turn deadline or cancellation. |
| `OCR_SAVE`, `ORIGINAL_SAVE` | Turn state and database write for pages or archived file records. |
| `ORIGINAL_CONFIG`, `ORIGINAL_WRITE`, `ORIGINAL_READ`, `ORIGINAL_INTEGRITY` | Bucket settings, write access, read access and size, or mismatched file digest. |

## Inspect a turn in PostHog

Set `POSTHOG_REGION` to `us` or `eu` and `POSTHOG_PROJECT_TOKEN` to that project's `phc_…` token in the server environment. Restart Next.js. Leaving either unset disables both logs and traces. Send a synthetic message and open **AI observability → Traces** in the same project. Find `kai.turn` or `bob.turn` by the run ID from the event stream.

Each new turn emits one trace. Demo emits a simulator span. Live mode adds a generation per model call and a span per allowed tool call. A delegation is a span named after the subagent, and the subagent's generations and tool spans nest under it. Every event carries an `actor` property: `kai`, `bob` or the subagent name. Inspect start times, latency, failures, tool names, model and available token counts. PostHog can estimate costs for recognized models. Trace delivery runs after the response, so a terminated process or a network failure can lose telemetry. Duplicate submissions reuse the original run.

The server uses the run ID as the event identity with person profiles disabled. It sends no account or conversation IDs, prompts, file contents, tool arguments, replies, memory or exception text. Keep model and tool names free of user data. The server SDK enables privacy mode. No browser recorder is installed.

### Server logs

In **Logs**, filter by service `bob-platform`. The server sends [structured logs](https://posthog.com/docs/logs/best-practices) with the package version and Node environment. The SDK batches delivery, so allow a few seconds for records to appear.

- Search for `agent_turn` and filter `run_id` by the run ID from the event stream. Compare `actor`, `duration_ms` and `success` with the AI trace. A failed turn has level ERROR even if the stream started with HTTP 200.
- Search for `http_request` for other Hono responses, including rejected requests and duplicate submissions. Filter by `http.request.method`, `http.route` (for example, `/api/conversations/:id`) or `http.response.status_code`. The level is WARN for 4xx, ERROR for 5xx and INFO otherwise. Better Auth has a separate router.

Logs omit raw URLs, headers and bodies. The server does not attach user or session IDs. See [ADR 0045](docs/adr/0045-posthog-server-logs.md).

## Verify

- `npm run check` runs strict types, lint, Vitest and the production build. `npm run coverage` reports V8 coverage for unit and adapter tests.
- `npm run evals` reports the behavior and regression evals of the 39 KAI and Bob cycles without a database or model. `npm run evals:postgres` adds the PostgreSQL tier.
- `npm run smoke` expects a running app in demo mode and an isolated database. It creates buyer and supplier accounts, checks that each talks with its agent and keeps its role, verifies authorization, retries a duplicate request and rejects a stale draft.
- `npm run live` expects a running app in live mode. For each role it uploads a generated 150-page PDF and requires the agent to cite the page of one clause. It prints each run ID to find the trace in PostHog. Without a paid key, run `npm run fake-openai` and start the app with `OPENAI_BASE_URL=http://127.0.0.1:55473/v1`.
- `npm run live:cases` checks KAI and Bob against the configured model, so each run is paid. Start the app in live mode on its own database and run `BETTER_AUTH_URL=http://localhost:3411 npm run live:cases`. Bob's evaluation also needs the id of a published Licitación, the demo Ficha de empresa and the app's `DATABASE_URL` on a loopback host: add `LIVE_TENDER_ID=<id> LIVE_SEED_COMPANY=1`. That case follows the supplier's journey in two turns: Bob evaluates the three areas and recommends, then prepares the Oferta when asked. `LIVE_REDUCTO=1` adds the scanned page for a server with `REDUCTO_API_KEY`. A failure is a model limitation to record, not a reason to loosen an assertion. See [tests/live-cases.mjs](tests/live-cases.mjs).
- `npx playwright install chromium` then `npm run e2e` runs browser tests against the same demo. To use installed Chrome set `BROWSER_CHANNEL=chrome`. Tests create temporary users and conversations in your test database.
- `npm run db:generate` produces reviewable SQL after a schema change. Better Auth tables were generated with the matching auth CLI. Keep the auth schema, adapter and migrations in sync.

## Scope

Intended for local development or a restricted demo. Registration is open only on a loopback origin. The app has no email delivery, account recovery, per-account spending quotas, retention job or background worker. Restrict access before enabling a paid model. Use synthetic material. Both agents accept three files per turn, 20 MiB each, 200 PDF pages and 1,000,000 extracted characters each. By default only extracted text persists. Operators can enable [private originals](#private-originals). Pages are searched with PostgreSQL full-text search in Spanish ([ADR 0017](docs/adr/0017-attachment-pages-searched-in-postgresql.md)). No OCR, embeddings or vector service is required.

Live turns include up to eight prior completed exchanges, older excerpts, enabled preferences, the current draft and the available file index. A subagent receives only its task and the file index. Bob’s two advocates receive a fixed task without the index and read only their own review material. Explicit model/tool budgets apply per turn. The turn timeout is four minutes for both agents. Lost connections can leave an uncertain provider charge. Reload to check saved state before resubmitting. A retry with a new request ID is a new turn.

See [architecture decisions](docs/adr/).
