# The cite tool reports whether the quote is on its page

_Accepted 2026-12-19. Builds on [0037](0037-kai-scan-ingestion.md) and [0017](0017-attachment-pages-searched-in-postgresql.md)._

In a live trial KAI read a scanned table correctly, «12.826,8 m²» on page 1, but the reply kept no source. Reducto returns exponents as HTML, so the labelled statements that 0037 appends said «12.826,8 m<sup>2</sup>». The model quoted the page as printed, the verifier found no such words and the turn only added «No se pudo comprobar alguna de las fuentes.» The cite tool had answered «Reference pending verification», so the model never learned that its quote missed.

Two changes follow.

The labelled statements of a scanned quantity table write `<sup>2</sup>` and `<sup>3</sup>` as ² and ³. The original table JSON stays on the page unchanged, next to the statements, so the OCR output is still evidence as received.

The cite tool checks each quote against its page with the same verifier the turn uses and tells the model whether it was found. A miss asks the model to cite again with words copied from readPages or searchPages. Every attempt is still recorded, so the turn still drops an unverified source and shows the warning. Verification stays exact: no normalization of the quote is added.

## Reproduce

Run `npx vitest run tests/reducto.test.ts tests/provider.test.ts`.
