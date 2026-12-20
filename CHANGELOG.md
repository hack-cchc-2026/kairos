# Changelog

## [Unreleased]

### Added

- Hack 2026 CChC reviewers can now follow the Las Condes case in Spanish, see both sign-in layouts and run a two-account demo with synthetic documents. [Hack #1](https://github.com/hack-cchc-2026/kairos/issues/1)

- In Bob, suppliers open the original Bases as a PDF and edit private copies of published documents in Univer Docs with autosave. After migrations 0021 and 0022, operators [register the published files](README.md#register-published-documents-in-bob) for each imported Oferta. [#164]

- The [two-account demo](README.md#1-probar-la-demo-con-dos-cuentas) walks reviewers through a sample tender, private offer reviews and delivery. The guide distinguishes simulated responses from live model behavior. [#168]

- Buyers can choose «Nueva licitación» → «Crear a partir de existente» and pick the registered quebradas tender (2345-96-LR26). KAI opens a new conversation with the buyer’s documents without uploading or scanning them again. «Crear nueva licitación» stays disabled in this demo. See [ADR 0181](docs/adr/0181-start-a-tender-from-a-registered-one.md). [#156]
- Buyers can start a new KAI chat by asking to reuse an earlier tender by code or subject. When one case matches, KAI opens editable copies by page, including the bases and numbered annexes it recognizes. Originals and prior decisions stay in the source chat. See [ADR 0177](docs/adr/0177-recover-prior-case-materials.md). [#14]

- Buyers and suppliers can open their own retained PDFs in the workspace and follow citations to the source page. The [private viewer](README.md#private-originals) uses the existing bucket. Earlier text-only records keep their available cited text. [#110]

- After migration 0014 and [private bucket setup](README.md#private-originals), buyers and suppliers can download new attachments and process an original again, including after a failed scan. Older attachments keep their extracted text. [#95]
- KAI shows an [error code](README.md#diagnose-a-failed-scan) when a scan fails. The failed event, run record and configured PostHog turn telemetry carry the same code. [#95]

- Suppliers can complete missing dates and add rows to published annex tables in Oferta before requesting reviews. [#129]
- Buyers can download their saved Bases and Anexos as Word from Revisión final. [#129]
- Operators can seed a delivery example for an existing buyer with `npm run db:seed -- <buyer-email>`. Supply the email on hosted demos. [#129]

- Suppliers can request both reviews in **Oferta**, read private evidence and acknowledge admissibility findings before sending. Editing the draft requires fresh reviews. The buyer sees the same submission under **Ofertas recibidas**. [#42] [#66]

- In demo chat, try «Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un». Bob fills the example tables from the Ficha and prices matching items. After completing the draft, ask «Revisa la Oferta» for both simulated reports. [#66] [#42]

- Bob can delegate independent committee and company reviews with server-verified citations. Apply migration 0012 for format 4 drafts. Submitted format 3 offers stay readable. [#42]

- Migration 0011 records immutable Oferta snapshots. Supplier API clients must send the integer `revision` returned by the Oferta as `baseRevision` on save and submit. [#42]

- Suppliers can review legal, financial and technical viability after selecting a tender and ask Bob for an editable offer with prices pending confirmation. Migration 0010 stops if submitted format 2 offers exist. [#66]

- Suppliers see, under each Insumo of Bob's APU in the Oferta tab, the consumption it forecasts for the published quantity, such as 150,18 h for 0,2 h/m over 750,9 m. It needs no price and never changes the published quantity. An Insumo with a load, such as 10 m³ per viaje, also shows the volume it moves and its direct cost: 36 trips read 360 m³ and $1.800.000. See [ADR 0054](docs/adr/0054-bidder-cubicacion-forecasts-consumption-from-the-published-quantity.md) and [ADR 0058](docs/adr/0058-insumo-load-forecasts-the-volume-the-bidder-moves.md). [#66]
- Buyers can ask KAI «Calcula el tramo y el cronograma para publicar el 21-12-2026» once the Partidas are costed. KAI stores the Tramo at that month's UTM and a Cronograma on Chile's working days, and asks again after a price or quantity change. Add «sin gran complejidad» or «de gran complejidad» to settle the mandatory analysis, and «y adjudicar el 15-03-2027» to set the award date, which otherwise holds publication. See [ADR 0056](docs/adr/0056-buyer-asks-kai-for-the-tier-and-schedule.md). [#66]
- Suppliers can ask Bob «Compara la maquinaria: la licitación pide 2 excavadoras» in an Oferta's conversation. Bob quotes the machines of that kind the Ficha declares and the difference. The comparison is orientative: it writes nothing and the published Requisito stays pending. See [ADR 0060](docs/adr/0060-bob-compares-required-machinery-on-request.md). [#66]
- Buyers and suppliers can speak or type in the same KAI or Bob conversation. Spoken requests are saved and can use files, memory and tools. [Configure transcription and playback](README.md#configure-speech) with a server API key. Apply migration 0015 before rollout. Each reply gets one voice request. The anonymous demo is retired. The thread API now returns only the documented message fields. [#72]
- Buyers can correct an illegible or misread scanned quantity in Ficha → Cantidades escaneadas. Reading the files again keeps the correction, and Ficha adds the Partidas of each unit separately. See [ADR 0051](docs/adr/0051-buyer-quantity-corrections-survive-reconstruction.md). [#55] [#65]
- KAI drafts the Bases of a Recompra from the cited clauses of the Licitación anterior and names any previous section it left out because it only has a title or lacks a verified source. See [ADR 0053](docs/adr/0053-bases-draft-from-cited-previous-clauses.md). [#65]
- Buyers see in Revisión final the 12 numerales of the case guide for their draft, with the previous tender's section and pages, and one open query to the simulated contact per Pendiente or title-only clause. Two clauses on one subject ask once, and writing the clause closes only its query. No row blocks publication. The rule that keeps an applicable Base Tipo PDF byte for byte is tested but not yet called while drafting. See [ADR 0068](docs/adr/0068-bases-guide-base-tipo-and-single-contact-queries.md) and [ADR 0070](docs/adr/0070-revision-final-shows-the-bases-guide-and-open-contact-queries.md). [#65]
- Buyers can calibrate the draft rubric in Revisión final on a synthetic offer. Overlapping contracts count once (42 months score 70), methodology uses its own weights, and the total weighs the three Criterios: the example reads 77,5 and 80,625, or 82,5 and 82,375 with training at 100. Weights that do not sum 100 at either level return no score. Nothing is saved and no real offer is graded. See [ADR 0066](docs/adr/0066-buyer-calibrates-the-rubric-on-a-synthetic-offer.md). [#65]
- KAI proposes the weights of the Licitación anterior when it drafts the Criterios, and Revisión final lists each requirement still blocking publication. See [ADR 0055](docs/adr/0055-previous-weights-as-criteria-proposal.md). [#65]
- Buyers can write the guarantees, fines and any other pending clause of the Bases in Revisión final. Each save checks the current version and is recorded in the clause history. See [ADR 0059](docs/adr/0059-buyer-writes-pending-clauses-in-final-review.md). [#65]
- Buyers can define the rubric of the technical Criterio in Revisión final, one sub-factor per technical-offer section, with its points and the evidence it requires. See [ADR 0061](docs/adr/0061-buyer-defines-the-technical-rubric.md). [#65]
- Buyers can ask KAI «Vuelve a revisar la licitación» at any time. Each request runs the review rules again on the current draft, lists the blocking Hallazgos and warnings, and replaces the stored ones without duplicating them. See [ADR 0063](docs/adr/0063-buyer-requests-a-new-review.md). [#65]
- Buyers can validate, rewrite or remove the tie-break rule in Revisión final. KAI proposes the drafting rule when none is saved, and a Licitación without a rule can still be edited but not published. See [ADR 0065](docs/adr/0065-buyer-edits-the-tie-break-rule.md). [#65]
- Buyers see, under each blocking Hallazgo that a cited source can resolve, a proposed correction with the current value, the proposed value and its source, and can accept or reject it in Revisión final. Accepting applies only that change and reviews the draft again; rejecting keeps the draft and the same proposal is not offered again. Both record the person and the revision, and a stale revision changes nothing. The first source is the approved matrix of the previous Licitación for weights that do not add up to 100. See [ADR 0067](docs/adr/0067-buyer-decides-cited-proposals.md). [#65]
- Buyers can accept or reject a cited correction when one administrative clause requires a performance guarantee and another plainly waives it. Rejection leaves the warning visible for Legal. Different amounts stay with Legal. See [ADR 0082](docs/adr/0082-buyer-decides-a-guarantee-conflict.md). [#65]
- Buyers see a warning in Cantidades escaneadas when a total stated in the documents, such as 4.110 m, differs from the sum of the Partidas of the same unit, such as 4.124,2 m. It cites the file, page and sentence, gives the difference and a question for the mandante, and leaves every Partida unchanged. See [ADR 0069](docs/adr/0069-stated-total-against-quantity-rows.md). [#65]
- GitHub Actions checks types, lint, unit tests, PostgreSQL migrations and tests, and the production build on pull requests and pushes to `main`. It uses a temporary PostgreSQL 17 database and has no deployment step. [#88]

- Developers can run opt-in live cases with `npm run live:cases` against an isolated server with `AGENT_MODE=live` and `BETTER_AUTH_URL`. They check that KAI neither confirms the amount nor publishes from chat, that a chat edit changes only the asked datum, that Bob abstains without a chosen Licitación and, with `LIVE_TENDER_ID`, writes the three Viabilidad areas with quotes that match the Licitación and the Ficha de empresa exactly without preparing anything, then prepares the Anexos, technical offer, APU and prices in a second turn with every price still for the person to confirm, while the buyer's amount and publication endpoints answer 403 and the Licitación stays unchanged. The KAI amount case names the previous code 9999-01-LE26, the edit case rebuilds the general data from the four synthetic PDFs of 2345-96-LR26 over two turns, and both fail when no Ficha is rebuilt. Bob's preparation turn gives the yield per Partida, as a person would. Bob's evaluation seeds the demo Ficha de empresa, so it needs `LIVE_SEED_COMPANY=1` and a `DATABASE_URL` on the app's loopback host. With `LIVE_REDUCTO=1` they also check that a one-page scanned table is read and cited. Accounts and PDFs are fictitious, and CI never runs them. [#65]
- Suppliers see the id of each Licitación in the list, the same id KAI publishes, so the buyer and supplier journeys can be matched. Developers can run the Las Condes journey from the PDFs to Bob's draft with `BROWSER_CHANNEL=chrome npm run e2e -- e2e/las-condes-journey.spec.ts --workers=1` against the demo server, with no seeded Licitación, Oferta or result. [#65]
- Buyers and suppliers can keep chat beside an open document, reopen closed tabs and switch themes. [#69]
- Buyers and suppliers land on «Mis licitaciones» at `/chat` when they have a Licitación or an Oferta, with each one's phase and closing date. Inside a conversation the «Plan de trabajo» shows which Pasos are done, waiting or pending, the documents open as tabs, «Historial» lists the stored facts newest first, and «Oportunidad» draws the knowledge graph of documents, sections and Citas. All of it is derived from data each account already reads, so neither side sees the other's private parts, and nothing there confirms, publishes or sends. Buyers now open «Revisar Bases técnicas» from the Bases técnicas document. See [ADR 0086](docs/adr/0086-workspace-derived-from-what-the-account-reads.md). [#69]

- Reviewers can download the [KAI buyer demo](examples/workspaces/Kai.html) and the [Bob supplier demo](examples/workspaces/Bob.html) and open each HTML file offline. Both use simulated interactions and reset on reload. [#53]
- Buyers can review the 2027 quebradas Recompra in Ficha, edit cited passages and stretch lengths, and decide on proposed wording. The demo asks five questions across two stages. Reprocessing preserves decisions and explicit exclusions. Legal review remains with the buyer. [#14]
- Buyers can review the new Presupuesto disponible in Ficha → Revisión final. The [guided interview](docs/adr/0047-guided-budget-review.md) and final review share the amount. Any change requires fresh confirmation before publication. Run `npm run db:migrate` before starting the server. [ADR 0038](docs/adr/0038-final-budget-confirmation.md)
- KAI reads scanned and mixed PDFs in live mode. Set the server-only Reducto key and per-page rate after authorizing [external processing](docs/adr/0037-kai-scan-ingestion.md). Failed scans leave the draft intact. [#55]
- Buyers can compare structured previous offers in KAI chat and review individual prices. A missing match can use a configured HTTPS catalog. See [input files and demo cases](README.md#compare-previous-offers). [#58]
- Buyers can draft missing Bases and Anexos while APU inputs await review. Correcting consumption recalculates the Partida and preserves saved sections. [#59]
- KAI shows buyers potential savings for a complete estimate with matching scope. An incomplete estimate shows only the known subtotal. The available budget stays unchanged. [#60]
- Developers can run `npm run evals` to check the 39 active KAI and Bob cycles with synthetic data and a simulated model, and `npm run evals:postgres` to add the PostgreSQL tier in a temporary database. The report lists each cycle's evidence, failures and untested criteria, and no live model runs. [#65]
- Developers can run the December 2026 SII classification demo with `npm run test:postgres -- tests/indicators.postgres.test.ts` in a temporary database. [#61]
- Buyers can review existing Bases técnicas in Ficha, inspect sources and edit clause text in Univer Docs. KAI can suggest a change to one clause. Saving records the decision and rejects stale versions. Run `npm run db:migrate` before deployment. [#62]
- Developers can review a draft Licitación with fixed rules that return Hallazgos citing the texts they read and the article broken. Only contradictions between structured data, such as weights that do not sum 100 or milestones out of order, a missing part of the minimum content and a closing date already past block publishing. Everything the rules read from free text, such as a date, an Anexo or a guarantee the Bases state against the structured data, leftovers of the previous Licitación, brands or fines, and any value the corpus has not confirmed gets a warning that cites both texts for the role that must check it before visación. The rules list the Visaciones by role without blocking publishing, and export the Bases and Anexos to Word with the Anexo numbers the Bases cite. Publishing runs the blocking rules again on the current draft, so a closing date that has passed or a structured contradiction refuses it whatever Hallazgos the draft stores. KAI does not call them yet. [#17]
- Developers can draft the Bases, Criterios and Anexos of a Recompra with `draftBases`. Each clause keeps its origin, and the Requerimiento wins over a contradicting previous tender. A clause that cites the repealed regulation, in its title or text, waits for the legal role to write it again, and a carried one is marked with its proposed replacement. Every Criterio has an Anexo field that feeds it, except the economic one, which scores the unit prices of the offer's economic part, so an offer prices each Partida once. Guarantee and fine values stay pending for the legal role. The Criterios come from one set of weights, missing weights stay pending for Abastecimiento, and neither the evaluation clause nor the tie-break restates a weight or names a Criterio. The technical Criterio scores by a rubric whose sub-factors each name their points, their evidence, the id of the Anexo field, Anexo or technical-offer section that holds it, and an all-or-nothing award or rising thresholds of which only the highest met counts. Without a complete rubric its formula stays pending for Abastecimiento: a Criterio's `formula` can now hold a Pendiente. A Criterio can list in `sources` the places it takes evidence from, each with its kind and id, and publishing refuses one that no place of its kind holds, an empty list, and a legacy bare id, which still parses. Publishing also refuses any Anexo field or table column that can carry a price or a figure for a Partida, such as an amount or a second text column in a table keyed by Partida, by the same rule the drafting uses to drop them, so an Anexo edited after drafting cannot give a Partida a second price. A clause on the Partidas, the Cronograma, the contract term or the available budget, a new subject, refers to that data instead of publishing its own value, and keeps its source's wording in its origin's `stated`, with a Pendiente for the role that owns the data to confirm it. The Bases restate no unit, description or specification of a Partida, and the Requisitos name no Anexo by number, so editing the Partidas or the Anexos after drafting leaves no stale wording. [#16]
- KAI's budget estimator has its [costing, tier and schedule rules](docs/adr/0027-budget-estimator-costing-tier-and-schedule.md): each Partida is costed from its APU in integer CLP, a corrected price recalculates the Presupuesto referencial, the result is compared with the previous estimate and award, the tier follows the amount in UTM and records whether the technical and economic analysis is mandatory, so an undecided one holds publication, a Presupuesto referencial changed after the tier was set holds publication until the tier and the schedule are recalculated, a Presupuesto referencial that the Partidas and their APUs no longer add up to, after a quantity changed or while a Partida lacks its APU, holds publication until the costing, the tier and the schedule are recalculated, and the schedule keeps the tier's minimum term in Chile time with every milestone off weekends and public holidays. A schedule whose closing leaves less than the tier's minimum term after the moment the tender is published holds publication, even when it kept the term from the planned publication. The tier uses the UTM SII published for the month of publication, from a table that covers November 2026 to January 2027: a tier computed at another UTM holds publication until it is recalculated, and a month the table lacks holds publication until Finanzas provides its UTM. A price without a source stays Pendiente. A tier must cite the article the norm table gives for its type: any other citation is refused when it is written and holds publication. Suppliers see the tier, its article, the award line and whether the analysis is mandatory, never the amount in UTM, which would give back the Presupuesto referencial. KAI chat calculates the APU. Procedure and schedule rules remain separate. [#15]
- KAI fills the Ficha of a Recompra from the PDFs of the Licitación anterior. Each datum shows its Origen and opens the cited page with the quote marked in the “Ficha” tab. An amount, count, quantity, duration or date counts only when its quote states it whole on the page, with its sign and its unit (pesos, meses, % or the Partida's own unit), right after its full label with no negation, and states no other candidate for it. KAI uses no PDF of another Licitación, of two Licitaciones or of none it can name, and tells you which files it set aside and why. Correcting the code of the Licitación anterior drops the Ficha rebuilt for the old code. Every Partida the PDFs name stays in the Ficha, and a Licitación without Partidas cannot be published. Data without a verified citation, and questions nobody has answered yet, stay as Pendientes with the role that must resolve them, so the Requerimiento and every Partida stay in the Ficha until someone answers. The Presupuesto disponible comes only from your answer, or stays a Finanzas Pendiente. The Licitación anterior also lists its criteria, schedule, annexes and clauses. KAI asks only about what changes or what the Licitación anterior lacks, per Partida for quantities. Demo mode rebuilds the Ficha from the [synthetic PDFs](README.md) of the demo case. Run `npm run db:migrate`. [#14]
- Contributors can use the [development skills index](AGENTS.md) to find the project rules and checks for each task. [#28]
- The server checks that a Licitación is complete before publication and that each Oferta follows the published format. Published tenders and submitted offers cannot be edited or deleted. [#13]
- Run `npm run db:migrate` to create the `kai` and `bob` schemas. For a local demo, `npm run db:seed` adds a buyer and a published sample tender. [#13]
- Each account chooses “Comprador” or “Proveedor” at registration. Buyers talk with KAI and suppliers with Bob, and neither can open the other agent. The role cannot change later. Run `npm run db:migrate`: existing accounts become buyers. [#12]
- Developers can [declare subagents](README.md#agents-and-subagents) for each agent with their own instructions, tools and limits. The server rejects a tool outside a subagent's list, and PostHog traces show which agent or subagent ran each step. [#12]
- Live mode has a [spending cap](README.md#live-mode-and-spending-cap) for all model calls, 100 USD by default. Each run records its tokens and cost. [#12]
- Both agents accept PDFs of up to 200 pages, 20 MiB per file, and search the pages of every attachment by text. [#12]
- Developers can [set upload, document and execution limits per profile](README.md#configure-profile-limits). The chat reflects the configured message and attachment limits. Existing defaults are unchanged.
- Servers configured for PostHog now send [API and turn logs](README.md#server-logs) to the same project. Operators can find a failed streamed turn by its run ID even when HTTP returned 200. The [observability skill](.agents/skills/bob-observability/SKILL.md) covers logging and privacy checks for contributors. [#67]
- Developers can [enable PostHog traces](README.md#inspect-a-turn-in-posthog) to inspect model calls, tool latency and failures without capturing conversation content. [#6]
- Long conversations now retain a bounded summary of older exchanges alongside the eight most recent completed turns. Open “Conversaciones → Memoria” to inspect the excerpts. Full message history remains available. [#4]
- Each user can save, edit, disable or clear preferences shared across their chats. Sharing starts off. Apply the database migration with `npm run db:migrate` before running this version. [#4]

- The public entry page offers email and password registration and sign-in through Better Auth. Each account retains its private conversations across sessions. [#1]
- Conversations stream replies and tool activity. Users can attach text-based PDFs and UTF-8 TXT files and inspect verified excerpts with page references. [#1]
- Users can edit draft titles and text, save revisions and download the current body as TXT. The editor rejects stale saves to protect newer changes. [#1]
- Developers can start locally with PostgreSQL and a built-in simulator, then configure a live model and specialize the agent through instructions and typed tools. [#1]
- history-analyst reads every labelled statement of the previous tender's PDFs in one call with readStatedFacts, instead of spending its tool calls on page searches. reconstructTender still checks each fact. See [ADR 0085](docs/adr/0085-history-analyst-reads-stated-facts-in-one-step.md). [#65]

### Changed

- KAI uses Bob’s voice and speech settings. Operators should update KAI’s private ElevenLabs profile from [the preset](agent_configs/kai.json) and keep the two agent IDs separate. [#72]
- Operators can identify failed model calls, tools and delegations in PostHog by actor and operation. Failed turns show the attachment error code when available. [#171]

- With [Realtime Mini](README.md#configure-speech), KAI and Bob keep listening during spoken requests. They can explain progress in their own words and summarize the saved answer. Ask «¿Cómo vas?» or add an instruction for the next turn. Ending the call discards unsent instructions. Set both private agent IDs to enable this mode. [#72]
- **Hablar con KAI** and **Hablar con Bob** start a call with one click, even on first use. The browser may still ask for microphone access. [#155]
- Visitors sign in from a form fixed over the public page's story instead of opening `/login` first. It stays centered on a phone and, from 1000 px wide, sits above the characters' faces with the headline to its left. `/login` stays for the private pages that send visitors back to sign in. See [ADR 0110](docs/adr/0110-sign-in-from-the-hero.md). [#102]
- Buyers can open [Acciones urgentes](docs/adr/0113-urgent-actions-tab.md) from the bell in KAI. The tab replaces the lists in chat and Ficha. Buyers can review suggestions, enter missing information and confirm the budget in the cards. The count updates as the draft changes. [#104]
- KAI and Bob open editable documents in Univer Docs. **Borrador** fills the tab and saves formatted versions automatically. Earlier text drafts open in the same editor. Editing pauses during an agent turn to prevent conflicting revisions. If Univer fails to load, the workspace stays open and shows an error in the editor. The separate title field and save, discard and TXT download buttons are gone. Clause, repurchase, tie-break and technical offer edits keep the wording and paragraph breaks in their existing records. After a failed form save, the editor reopens with the latest unsaved text. Apply migration 0016 before rollout. Clients must send `document` with `title` and `baseRevision` when saving a version. The agent tools are now `createDocument` and `reviseDocument`. [#98]

- KAI and Bob now open **Mis licitaciones** after login, including for new accounts. Buyers start a tender from **Nueva licitación** in the left menu. Suppliers can browse **Licitaciones** there or start an offer from **Disponibles para postular**. KAI now shows its logo in the list header and account menu. The collapsible left menu groups the plan, **Actividad**, **Documentos de la licitación** and account access. Chat starts with a blank message area and omits the repeated agent heading and avatar. The offer API returns revision metadata in `history` for **Actividad**. **Progreso** shows live updates during a reply. [#84]
- The domain glossary is a single [GLOSSARY.md](GLOSSARY.md) with one section per context and the relations between them. `GLOSSARY-MAP.md`, `src/tenders/GLOSSARY.md` and `src/offers/GLOSSARY.md` are gone. See [ADR 0099](docs/adr/0099-single-glossary-with-a-section-per-context.md). [#86]

- The public page and sign-in screen share the Kai/Bob by KAIROS logo. The story keeps its final message on screen. Visitors can pause or replay the animation and sign in at any time. [#1]

- KAI, Bob and their subagents can use `gpt-6.3-astra` with medium reasoning and tools. Set the [live model and prices](README.md#live-mode-and-spending-cap) together. See [ADR 0096](docs/adr/0096-astra-uses-responses-with-medium-reasoning.md). [#20]
- In `AGENT_MODE=demo`, buyers and suppliers no longer see «Modo de prueba · respuestas simuladas» in the header or above the conversation, on desktop or phone. Each simulated reply still starts with «KAI · Modo de prueba ·» or «Bob · Modo de prueba ·». See [ADR 0091](docs/adr/0091-demo-mode-marks-replies-not-the-screen.md). [#78]
- Suppliers can submit through `POST /api/conversations/:id/offer/submit` with both reviews current and `acknowledgedIds` for every admissibility finding alongside `baseRevision`. Migration 0013 records the IDs, account and time together. Warnings need no acknowledgement. [#42] [#66]

### Fixed

- KAI can identify the open tender or guided draft during a call without waiting for a chat reply. It distinguishes the draft from the earlier tender. [#72]
- KAI keeps a [cited objective](docs/adr/0192-guided-objective.md) during a guided interview and asks what should change. Buyers can replace the objective in Ficha. [#72]

- KAI and Bob start a [voice call](docs/adr/0191-voice-in-the-open-tender.md) with the open tender and current step. They receive updates when the workspace changes. KAI can identify a previous tender even while the new draft has no name. [#72]

- When buyers reuse an earlier tender, KAI keeps the cited objective and asks what they want to change. A shorter citation lets the Ficha keep a long description in full. Unexpected turn failures now offer a retry. See [ADR 0186](docs/adr/0186-reuse-the-cited-objective.md). [#163]

- KAI lists and copies a buyer's documents only when the filename contains the complete registered tender code. Matching ignores letter case and accepts separators such as hyphens and underscores. [#161]
- On phones, buyers have larger touch targets for «Volver» and «Cerrar» in «Nueva licitación». Screen readers now announce the close button in Spanish. [#161]

- The [browser PDF viewer](docs/adr/0193-full-tab-pdfs.md) fills the document tab in KAI and Bob. The filename stays in the tab label. Download and new-tab links remain in the conversation. [#110]

- Buyers who reuse a tender in KAI can open the [original PDF](docs/adr/0184-pdf-source-for-reused-tenders.md) in the browser and edit the copy separately. Run `npm run db:migrate` before deploying. Earlier copies without a verified source keep their extracted text. [#110]

- KAI opens administrative bases, technical bases and numbered annexes directly from the document tree when a historical PDF has an archive header or a saved page has a short source quote. [#14]

- In Acciones urgentes, buyers now save or discard clause and tie-break edits before switching cards or tabs. If saving fails, the card keeps the text for retry. See [ADR 0176](docs/adr/0176-urgent-document-edit-lock.md). [#150]
- Only one tab can use voice at a time in the same browser profile. Voice calls keep one microphone open across replies and pause it during typed turns. Ending the call or hiding the tab releases it. Click to start again when you return. If the open conversation is no longer available, the app offers a new chat before recording. [#72]
- Switching accounts in another tab blocks voice activation and prevents a first message from creating a chat under the new account. Reopen the chat after switching accounts. [#72]

- KAI and Bob keep your Borrador intact when you ask questions, quote instructions or request a chat reply by voice or text. A one-paragraph summary stays in chat. You can still replace quoted wording, request a separate edit or ask for an editable document from a PDF in the same message. In demo mode, «Resume mi borrador. Omite el PDF.» quotes only the draft. Bob can read an attached Oferta before you choose a Licitación. Choose one for advice on participating or to prepare a draft for an Oferta, even if you attach a PDF. [#148]

- Bob shows missing company details in Spanish, keeps published Anexo numbers and displays the closing time in Santiago. The Oferta distinguishes missing prices from proposals and shows when both reviews are current. [#133]
- Bob hides internal company keys in pending annex cells, submission blockers, and the work plan, including when column labels contain punctuation. Supplier notes, saved drafts, and reviews stay intact. [#143]

- Suppliers can ask Bob «¿Cómo va la oferta?» to see the same eight steps as the work plan. Editing the Oferta reopens both reviews, and the plan shows which findings need acknowledgment before sending. [#127]

- KAI and Bob can answer on Luna again, including in conversations with an editable document. [#142]

- After reconstruction, ask KAI «Avanza hasta la revisión final» to draft missing Bases and Anexos and review the result. Open decisions stay with their owners and publication remains a separate action. Revisión final identifies each pending clause and the responsible team. [#123]

- In Word downloads, Anexos start on a new page. Tables repeat their column headings on each page and keep each response beside its field. [#138]

- Bob uses the published equipment and experience annexes in the simulator and flags refusals in the actual declaration. The supplier provides the representative’s tax ID. [#129]

- KAI can reuse labelled facts and their page citations across the current PDFs when rebuilding a Ficha, reducing omissions in long reconstructions. [#145]

- KAI and «Plan de trabajo» now show the same saved progress. Ask «¿Cómo va la licitación?» to check which files were processed and which decisions remain open. [#123]

- While KAI or Bob works, «Progreso» now describes the step in Spanish, such as «Leyendo los adjuntos» or «Verificando las citas», instead of internal tool names like «readPages» or «cite». Any step without a phrase reads «Trabajando en tu solicitud», and the chat's scroll button announces «Ir al último mensaje». The activity stream and traces keep the internal names. See [ADR 0117](docs/adr/0117-progreso-in-spanish-at-the-display.md). [#113]
- When buyers ask KAI to complete the Bases, it now drafts missing Bases técnicas or Bases administrativas even if the other list already has clauses. Saved clauses and review decisions stay intact. [#108]

- KAI and Bob mark the current plan step with a static dot. When «Revisar bases» is the current step, KAI tells buyers how to request the missing Bases administrativas. [#105]

- Buyers and suppliers can choose a saved original after a failed upload or scan without reloading the conversation or losing their message. [#114]
- KAI and Bob keep working if you reload the chat after the server accepts your message. The conversation shows progress and displays the saved reply and documents automatically. [#93]

- KAI and Bob can verify recent file citations again when answering a short follow-up by voice or text. A previous reply alone cannot add a citation to the new answer. See [ADR 0120](docs/adr/0120-follow-up-citations.md). [#124]

- KAI and Bob now show headings, bold text, lists and tables as replies arrive and when you reopen a conversation. Wide tables scroll within the reply. [#94]

- On short screens the sign-in card leaves the headline and playback controls visible. Both sign-in forms provide 44 px touch targets on phones. [#111]
- In the opening story, the client now cuts the ribbon with an arm that hangs from her shoulder, instead of one that started at her hip and lay at ground level. [#102]
- The opening line on the public landing page now fades out once, and the value proposition remains readable through the end of the animation. [#1]

- The Borrador browser tests wait for the editor to receive keyboard focus after the agent updates the document. [#128]
- The supplier browser test checks the methodology shown by the Univer edit control before verifying saved corrections to an Oferta. [#128]
- KAI no longer loops through readTender and registerNeed, and history-analyst no longer resends every fact to reconstructTender, until a rebuild stops. Each reply registers the need, delegates and rereads the draft at most once, and an unverified datum stays a Pendiente. See [ADR 0083](docs/adr/0083-kai-rebuilds-once-per-reply.md). [#65]
- KAI no longer says it changed the plazo, scope or quantities while the draft still holds the old value. registerNeed now returns `awaitingRebuild` with each stated change the draft does not hold yet, and KAI rebuilds with history-analyst and checks readTender before calling it saved. See [ADR 0073](docs/adr/0073-register-need-lists-changes-awaiting-rebuild.md). [#65]
- Revisión final names the section, field, historical amount or date blocking publication and keeps the responsible team and reason in Spanish. Buyers can also tell the question deadline from the answer publication date in Acciones urgentes. [#132]
- Buyers can tell KAI «Cambia solo el plazo del contrato a 18 meses» and the draft stores 18 months at once, without rebuilding the Ficha. Every other datum and source stays; the plazo loses its PDF page because the value now comes from the person. Scope and quantities still need a rebuild, and a published Licitación cannot change. See [ADR 0075](docs/adr/0075-registerneed-stores-a-stated-contract-length.md). [#65]
- KAI no longer tells the buyer the plazo is saved when the draft has no general part to hold it, such as after reading a PDF that lacks the required general data. registerNeed returns `notSaved`, which names each change still pending, and KAI relays it instead of filling the missing data. See [ADR 0077](docs/adr/0077-registerneed-says-in-words-what-is-not-saved.md). [#65]
- Buyers see the Licitación as «En preparación», «En revisión final» (inside Revisión final) or «Publicada» instead of «Licitación en borrador · solo lectura». The stored draft and published states and publication rules stay the same. See [ADR 0079](docs/adr/0079-buyer-sees-three-tender-states.md). [#65]
- KAI cites quantities read from a scanned table in m² or m³. The OCR statements now write «12.826,8 m²» instead of «12.826,8 m<sup>2</sup>», and the cite tool tells the model when a quote is not on its page so it can quote again. An unverified source is still dropped and flagged. See [ADR 0071](docs/adr/0071-cite-reports-whether-the-quote-is-on-its-page.md). [#65]
- On touch screens, tapping a reference in the Bases técnicas review keeps its source viewer open. Only a mouse pointer opens or closes the viewer on hover. [#65]
- KAI records a historical amount of the Licitación anterior only when the buyer affirms it. A message that negates, excludes, asks about or conditions an amount, such as «No confirmo los montos…», leaves it pending, and a partial confirmation records only the affirmed amounts. The final Presupuesto disponible still needs its separate confirmation in Revisión final. See [ADR 0044](docs/adr/0044-only-affirmed-historical-amounts-count.md). [#65]

### Removed

- The «Iniciar sesión» button is gone from the public header, because the form over the story replaces it. Signed-in visitors keep «Abrir agente». [#102]
- The eval runbooks in `docs/` (`behavior-evals.md`, `kai-estimate-evals.md`, `repurchase-evals.md` and `technical-review-eval.md`) are gone. `npm run evals` runs the same tests through the cycle catalog in `tests/evals/cycles.ts`. The price comparison inputs and `KAI_PRICE_CATALOG_URL` are now in the [README](README.md#compare-previous-offers). [#91]

### Security

- Git ignores every `.env*` file except `.env.example` again, so local variants such as `.env.production` or `.env.test` stay out of commits. [#65]
- Local registration rejects invalid account roles with HTTP 400 before a failed insert can expose an email in server logs. Hosted registration stays closed. [#115]
- Hosted demos show only **Iniciar sesión** and reject public registration. Local demos and tests keep sign-up on loopback. Operators can [create both demo accounts](README.md#hosted-demo-accounts) and save their credentials outside the repository. Git ignores both credential filenames. See [ADR 0090](docs/adr/0090-hosted-demo-has-two-operator-provisioned-accounts.md). [#78]

[#1]: https://github.com/kairos-engineering/bob-platform/issues/1
[#4]: https://github.com/kairos-engineering/bob-platform/issues/4
[#6]: https://github.com/kairos-engineering/bob-platform/issues/6
[#12]: https://github.com/kairos-engineering/bob-platform/issues/12
[#13]: https://github.com/kairos-engineering/bob-platform/issues/13
[#14]: https://github.com/kairos-engineering/bob-platform/issues/14
[#15]: https://github.com/kairos-engineering/bob-platform/issues/15
[#16]: https://github.com/kairos-engineering/bob-platform/issues/16
[#17]: https://github.com/kairos-engineering/bob-platform/issues/17
[#20]: https://github.com/kairos-engineering/bob-platform/issues/20
[#28]: https://github.com/kairos-engineering/bob-platform/issues/28
[#66]: https://github.com/kairos-engineering/bob-platform/issues/66
[#53]: https://github.com/kairos-engineering/bob-platform/issues/53
[#55]: https://github.com/kairos-engineering/bob-platform/issues/55
[#58]: https://github.com/kairos-engineering/bob-platform/issues/58
[#59]: https://github.com/kairos-engineering/bob-platform/issues/59
[#60]: https://github.com/kairos-engineering/bob-platform/issues/60
[#61]: https://github.com/kairos-engineering/bob-platform/issues/61
[#62]: https://github.com/kairos-engineering/bob-platform/issues/62
[#65]: https://github.com/kairos-engineering/bob-platform/issues/65
[#67]: https://github.com/kairos-engineering/bob-platform/issues/67
[#69]: https://github.com/kairos-engineering/bob-platform/issues/69
[#72]: https://github.com/kairos-engineering/bob-platform/issues/72
[#78]: https://github.com/kairos-engineering/bob-platform/issues/78
[#42]: https://github.com/kairos-engineering/bob-platform/issues/42
[#132]: https://github.com/kairos-engineering/bob-platform/issues/132
[#84]: https://github.com/kairos-engineering/bob-platform/issues/84
[#88]: https://github.com/kairos-engineering/bob-platform/issues/88
[#86]: https://github.com/kairos-engineering/bob-platform/issues/86
[#128]: https://github.com/kairos-engineering/bob-platform/issues/128
[#91]: https://github.com/kairos-engineering/bob-platform/issues/91
[#93]: https://github.com/kairos-engineering/bob-platform/issues/93
[#94]: https://github.com/kairos-engineering/bob-platform/issues/94
[#110]: https://github.com/kairos-engineering/bob-platform/issues/110
[#95]: https://github.com/kairos-engineering/bob-platform/issues/95
[#124]: https://github.com/kairos-engineering/bob-platform/issues/124
[#102]: https://github.com/kairos-engineering/bob-platform/issues/102
[#105]: https://github.com/kairos-engineering/bob-platform/issues/105
[#115]: https://github.com/kairos-engineering/bob-platform/issues/115
[#104]: https://github.com/kairos-engineering/bob-platform/issues/104
[#111]: https://github.com/kairos-engineering/bob-platform/issues/111
[#113]: https://github.com/kairos-engineering/bob-platform/issues/113
[#114]: https://github.com/kairos-engineering/bob-platform/issues/114
[#98]: https://github.com/kairos-engineering/bob-platform/issues/98
[#138]: https://github.com/kairos-engineering/bob-platform/issues/138
[#129]: https://github.com/kairos-engineering/bob-platform/issues/129
[#143]: https://github.com/kairos-engineering/bob-platform/issues/143
[#108]: https://github.com/kairos-engineering/bob-platform/issues/108
[#145]: https://github.com/kairos-engineering/bob-platform/issues/145
[#123]: https://github.com/kairos-engineering/bob-platform/issues/123
[#127]: https://github.com/kairos-engineering/bob-platform/issues/127
[#148]: https://github.com/kairos-engineering/bob-platform/issues/148
[#142]: https://github.com/kairos-engineering/bob-platform/issues/142
[#133]: https://github.com/kairos-engineering/bob-platform/issues/133
[#150]: https://github.com/kairos-engineering/bob-platform/issues/150
[#155]: https://github.com/kairos-engineering/bob-platform/issues/155
[#156]: https://github.com/kairos-engineering/bob-platform/issues/156
[#161]: https://github.com/kairos-engineering/bob-platform/issues/161
[#163]: https://github.com/kairos-engineering/bob-platform/issues/163
[#168]: https://github.com/kairos-engineering/bob-platform/issues/168
[#171]: https://github.com/kairos-engineering/bob-platform/issues/171
[#164]: https://github.com/kairos-engineering/bob-platform/issues/164
