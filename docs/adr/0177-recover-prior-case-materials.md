# Bring the buyer's earlier case into a reuse request

2026-12-20. [#14](https://github.com/kairos-engineering/bob-platform/issues/14). Extends [0004](0004-delivery-and-drafts.md), [0036](0036-guided-repurchase-review.md), [0105](0105-private-attachment-originals.md) and [0108](0108-admitted-turns-survive-reload.md).

A new chat used to start without the earlier tender even when the buyer asked to reuse it. The buyer had to find and upload the files a second time.

On the first message without uploads, KAI looks for an affirmative reuse request naming a tender code or up to three distinctive subject words. It searches processed pages in the same buyer's earlier conversations. Each file must declare one readable code. Spanish full-text search checks that the files for a code cover all subject words. A QA stamp excludes the conversation. Identical sets of file names and pages under one code count once. Different matching sets leave the choice with the buyer. An upload, a negative request, a question or a later message skips this search.

Admission copies the processed text with new attachment IDs in the same transaction as the message. Refused turns and retries add nothing. Only the source chat retains the original bytes. The new chat inherits no earlier answers, decisions or approvals. The first KAI reply reconstructs editable passages before the model runs. A request mentioning quebradas starts the existing interview. Other subjects open with a general question. Historical amounts remain subject to confirmation.

A draft shows a page editor for each recovered file. A PDF with recognizable headings also gets shortcuts to its administrative bases, technical bases and numbered annexes. Each shortcut edits the same passages as the full file. Page labels, original text and lettered annex numbers remain visible. The editor preserves extracted text and page boundaries. Word layouts, embedded tables and original file downloads require the source chat. An unrecognized heading leaves the full file available.

The interview keeps observations, historical warnings and quantities visible on large files. Other passages stay in the page editor. Saving a page leaves other pages and the buyer's answers intact. KAI reads edited passages and decisions through readTender and can look up original pages on demand.
