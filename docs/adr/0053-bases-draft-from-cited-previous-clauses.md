# Bases drafts start from the cited clauses of the previous tender

_Accepted 2026-12-19. Builds on [0036](0036-guided-repurchase-review.md) and the drafting rules recorded in the changelog for #16 and #59._

`draftBases` can carry clauses from a previous tender, but the KAI preparation passed it an empty list. A Recompra drafted from the Licitación anterior therefore lost its payment, fines or waste-disposal wording even when Ficha held it with a cited page.

Preparation now reads the stored clauses of the previous tender. A clause enters the draft only when its text is stored and a verified citation states it. Its subject comes from its title through a fixed list of words. A title that matches none falls back to the part's open subject, so a carried clause never wins a subject by guess. The drafting rules decide the rest: the Requerimiento still wins over a contradicting previous clause, and a clause that cites the repealed regulation waits for the legal role.

A section that only has a title, or whose text has no verified source, is not carried and KAI names it with its reason in the reply. KAI never invents a citation for it.

Previous Anexos stay out of this decision: Ficha stores only their titles, not the fields the drafting needs.
