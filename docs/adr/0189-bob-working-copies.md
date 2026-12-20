# Keep suppliers’ working copies separate from published evidence

2026-12-20. [#164](https://github.com/kairos-engineering/bob-platform/issues/164). Extends [0049](0049-workspace-document-tabs.md), [0105](0105-private-attachment-originals.md) and [0112](0112-univer-document-editing.md).

Suppliers need to edit the text of every document published for a tender. The conversation may also contain the supplier’s private evidence. The document tree previously grouped both under **Mi oferta** and could leave out uncited Word files.

An operator identifies each published original in a completed import by its attachment ID, digest and page count. Registration checks the supplier’s draft Oferta, conversation, tender and import together. A mismatch cancels the batch. An identical retry keeps existing titles and edits. Filenames, message order and citations cannot classify a file.

The manifest can identify one PDF as the official Bases. It opens in the native PDF viewer when the supplier enters the offer. Templates tagged as annexes replace the summary of the same forms in the document tree. Unregistered tenders retain their existing views.

Each file in **Documentos publicados** opens a complete private copy in Univer Docs. The editor reads the extracted paragraphs in page order as revision zero. It saves a new validated body after an editing pause. Every revision belongs to its own attachment, separate from the conversation’s Borrador. The published text can exceed the Borrador limit of 60,000 characters. These copies allow one million characters and a request of up to 12 MiB including formatting. Both limits apply only to the working copy endpoint.

The offer lock serializes edits with submission. A stale save fails and the editor retains the user's changes. The server refuses edits after submission. Previously saved revisions are immutable.

The original bytes, searchable pages and citations stay intact. OCR and extracted text may lose layout, tables and signatures. The supplier can consult the source file to resolve discrepancies. KAI and other accounts have no access to these copies.

Under [0018](0018-tender-and-offer-parts-and-publishing-rules.md) and [0096](0096-review-and-send-in-offer.md), only the structured Oferta supplies the answers, technical text and prices for delivery. The person transfers the intended values into **Oferta**, reviews them and decides whether to send. A private edit cannot change an answer, confirm a price or bypass review.
