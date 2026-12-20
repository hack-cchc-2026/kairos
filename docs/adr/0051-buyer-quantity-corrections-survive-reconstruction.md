# Buyer quantity corrections survive reconstruction

_Accepted 2026-12-19. Extends [0037](0037-kai-scan-ingestion.md) and follows [0032](0032-history-of-tender-and-offer-writes.md)._

A scanned table can return an illegible or misread quantity. Before this decision the buyer could only ask KAI to read the files again, and each reconstruction replaced the Partidas with the new extraction.

The buyer corrects a scanned Partida quantity in Ficha → Cantidades escaneadas. The server accepts the correction only for the owner of the draft conversation and only when the row the form read still matches the stored row: same index, id, description, unit and cited page. Otherwise it answers 409 and keeps the draft. The correction is stored in the registered need with its source, and the quantity loses its document citation because the buyer, not the PDF, states it.

A later reconstruction applies each correction whose description cites the same attachment, page and quote and whose unit matches, and does not ask again about that quantity. A reconstruction that drops or changes a corrected Partida is refused and the draft stays as it was. The chat agent cannot write corrections: the tool input omits them.

Ficha adds the rows of each unit separately. Metres and square metres never add up, and an unread row is counted apart instead of being treated as zero.
