# Open the retained PDF when a buyer reuses a tender

2026-12-20. [#110](https://github.com/kairos-engineering/bob-platform/issues/110). Extends [0105](0105-private-attachment-originals.md) and [0115](0115-view-original-pdfs.md). Supersedes the source chat restriction on viewing PDFs in [0177](0177-recover-prior-case-materials.md) and [0181](0181-start-a-tender-from-a-registered-one.md).

KAI copies the text of each page into a new conversation so the buyer can edit it. That text loses the layout of the original. When the buyer selects a registered tender or asks KAI to reuse one, keep the source attachment ID with the copy. A second copy points to the same source. Only the source conversation stores the bytes and offers reprocessing.

The workspace uses the copy's ID for citations and the source's ID for viewing. The buyer must own both conversations. The existing private route checks ownership of the source, the digest and the PDF signature. The browser opens the cited page in the document pane. A separate tree entry opens the editable text and preserves the annex shortcuts.

Migration 0020 adds an indexed, nullable foreign key. PostgreSQL prevents deleting a source while copies still point to it so their citations stay usable. A copy cannot also store an original digest.

A missing link leaves earlier text available. The schema migration does not infer a relationship from a filename. Restoring a historical link requires separate verification of ownership, the archived file and the corresponding pages.
