# Read an uploaded PDF at the cited page

2026-12-20. [#110](https://github.com/kairos-engineering/bob-platform/issues/110). Extends [0086](0086-workspace-derived-from-what-the-account-reads.md), [0100](0100-workspace-navigation.md) and [0105](0105-private-attachment-originals.md).

A citation lets the reader check words. The source layout, stamps and tables may explain which figures belong together. Keep the extracted text for search and citations and show the original PDF when the owner has a retained copy.

KAI lists the conversation's PDFs under **Antecedentes**. Bob lists the supplier's own PDFs under **Mi oferta**. A published Licitación gives Bob no access to the buyer's uploads. Group by attachment ID so two uploads with the same name remain distinct. A saved PDF needs no citation to appear. It opens on its first cited page, or page one when there are no citations. Following a page reference opens the requested page. Links from chat also work in a separate tab.

The inline route requires a session and ownership. Check conversation membership and verify the stored digest before returning any bytes. Only files with a PDF name and PDF signature may open inline. Use private, no-store responses, forbid type sniffing and allow only this origin to frame the PDF. The download remains a separate attachment response.

The browser provides the viewer. Keep the download and new-tab links above it for browsers that cannot embed PDFs. If the original was never retained, the reader identifies that limitation and shows available cited page text. Do not reconstruct files or initiate OCR when opening a document.
