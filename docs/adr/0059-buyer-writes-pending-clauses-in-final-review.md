# The buyer writes pending clauses in Revisión final

_Accepted 2026-12-19. Builds on [0032](0032-history-of-tender-and-offer-writes.md), [0038](0038-final-budget-confirmation.md) and the technical clause review of #62._

Drafting leaves the bid bond, the performance bond and the fines as Pendientes for Legal, because the norm table has no verified values. Nothing in the app let a person write them. The only editor covered Bases técnicas clauses that already had wording, so a Recompra could never reach publication through human actions.

Revisión final lists every clause of the Bases whose text is a Pendiente and that does not refer to structured data, with the reason the drafting gave. The buyer writes its wording and saves it. The server accepts the write only for the owner of the draft conversation, only for the current revision of the Licitación, and only while the clause is still pending. Saved wording goes through the existing clause review. A clause that refers to structured data never gets its own value.

Each write takes the same lock as a technical edit and adds one row to the clause history with the writer, revision and an empty previous text. A stale revision answers 409 and changes nothing. KAI has no tool for this write. Under [0030](0030-organizations-own-tenders-and-offers.md) and the single demo contact, the buyer answers for the legal role. Mapping that role to a separate person is outside this decision.
