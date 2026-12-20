# KAI reads scanned pages after turn admission

2026-12-19. Extends [0004](0004-delivery-and-drafts.md), [0009](0009-limits-per-profile.md) and [0017](0017-attachment-pages-searched-in-postgresql.md). Preserves [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and the evidence rules in proposal [0026](0026-history-analyst-rebuilds-the-ficha-from-cited-facts.md). [#55](https://github.com/kairos-engineering/bob-platform/issues/55).

Local text extraction can silently miss a table even on a page with a text header. KAI checks every PDF locally for blank text pages and raster image operators. Either signal requires OCR on the whole file. This conservative test can include logos. Text-only PDFs and UTF-8 TXT stay local. Bob keeps its local reader.

Only configure a live server authorized to send such PDFs to Reducto. Set REDUCTO_API_KEY and REDUCTO_USD_PER_PAGE to the contracted rate in USD. The server checks session, ownership, limits and request identity before sending bytes. A scan's hash includes its original bytes. Reserve the full batch in the admitted run under the spending cap before the first upload and count it in the model budget. Failed or uncertain calls retain this conservative estimate. Replays never reissue calls. A new request can incur a new fee. Use the turn signal and deadline. Never log the file, URL, credentials or provider errors.

Use [Upload](https://docs.reducto.ai/upload/overview) with a neutral filename and [Parse](https://docs.reducto.ai/parse/overview) with settings.model set to r-1-mini. Preserve block order per page and [JSON table rows](https://docs.reducto.ai/configs/parse/table-output-formats) with headers. Do not merge across pages. For the exact Partida, Descripción, Cantidad, Unidad layout with explicit p identifiers, append readable labelled statements for the existing citation verifier. A missing or ambiguous quantity produces no quantity statement. Other layouts remain available as evidence and may need manual interpretation. The original table remains next to each statement.

Store only validated page text, atomically for the entire upload batch. Missing pages stop reconstruction with the page number and a task for Abastecimiento. A failed run leaves the previous draft and evidence in place. The provider's reading can be wrong. A citation verifies the extracted page text, not image accuracy. No PDF confirms a monetary value.

## Reproduce K3

Run `npm test -- tests/reducto.test.ts tests/limits.test.ts` and `npm run test:postgres -- tests/scans.postgres.test.ts` on an isolated test server. The versioned synthetic case uses a seven-page PDF with an inline raster table, injected HTTP responses and scripted facts through reconstructTender. The two variants check extraction, cited reconstruction, rejection of the wrong page, abstention, correction and replay independently of any live OCR or model assessment.
