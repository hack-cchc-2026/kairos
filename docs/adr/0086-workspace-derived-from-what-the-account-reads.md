# The workspace's plan, documents, Historial and graph are derived from what the account reads

_Proposed 2026-12-19. Extends [0049](0049-workspace-document-tabs.md). Precedes the Historial screen of [0032](0032-history-of-tender-and-offer-writes.md). Keeps the access rules of [0030](0030-organizations-own-tenders-and-offers.md) and the confirmations of [0038](0038-final-budget-confirmation.md), [0039](0039-buyer-price-evidence.md) and [0044](0044-only-affirmed-historical-amounts-count.md)._

The offline demos of [#69] (`examples/workspaces/Kai.html` and `Bob.html`) show a plan of work, a tree of documents, an activity log, a knowledge graph and a list of tenders. 0049 brought their shell: tabs beside the conversation. The rest needs data. None of it exists as a table, and adding tables would store a second copy of what the Licitación, the Oferta and the Conversación already hold.

**Derived on each read, never stored.** One pure function, `workspaceOf` in `src/workspace/`, takes what the account already receives for a conversation and returns the plan, the documents, the Historial and the graph. The home list applies the same phase rules on the server. Nothing in this decision adds a column, a table or a write. Reloading the page derives everything again from the stored state.

**A Paso is done only on a stored fact.** The «Plan de trabajo» lists the Pasos of a Licitación or an Oferta. Each Paso has a rule over stored data. KAI's opportunity is done once the Licitación anterior is stored, and its Bases técnicas once the Licitación holds technical clauses. Bob's opportunity is done once the server computes the recommendation of the three areas, its Anexos once no blocker of «Para enviar» falls inside them, and its Oferta económica once no Partida lacks its price or its APU. A Paso waits for the person only while something stored waits for them, such as a Pendiente or an open proposal of the technical review. No click, open tab or message marks a Paso as done. A published Licitación or a sent Oferta has no Paso in progress or waiting. The plan calls its rows «Pasos» because 0033 reserves «Etapa» for the preparation of one area of the Oferta. For the same reason Bob's last Paso is «Preparar el envío»: 0032 reserves «Revisión» for 0033's adversarial review. KAI's last Paso keeps «Revisión final», the name of the buyer's existing screen.

**Privacy follows from the input.** KAI's side reads the Conversación with its Ficha, the technical review and the Borrador. It never receives an Oferta, so the Viabilidad, the APU and the Dudas of a supplier cannot reach the buyer's tree, Historial or graph. Bob's side reads the Oferta view, which carries only the published parts of the Licitación under [0018](0018-tender-and-offer-parts-and-publishing-rules.md), and its own Borrador. The buyer's APU, Presupuesto referencial, Requerimiento, Licitación anterior, Hallazgos and Visaciones never reach the supplier's side. No filter removes private data after the fact: each side derives from the views its role already reads.

**Tabs are addressed by document id.** Each document of the tree has an id that the tab strip, the tree and every link of the Historial and the graph use. Two tabs are not documents: «Oportunidad» shows the knowledge graph and «Historial» shows the Historial. They open and close like documents but have no reader, no meta line and no lock of their own. A link opens its document and scrolls to the section when it has one.

**The Historial shows only facts stored today.** 0032 said its first delivery has no Historial screen. This screen comes first and reads what is already stored: replies with a Cita, each recorded revision of a clause in the technical review, which the Ficha carries so they stay after publishing, the confirmed amount, the current Versión of the Borrador and the sending of an Oferta. It writes nothing and does not invent dates or authors. When 0032's history tables land, they become the source of this screen, and the screen keeps its name.

**The home lists the account's work.** `/chat` without an id shows «Mis licitaciones» when the account has a Licitación or an Oferta: the buyer's Licitaciones or the supplier's Ofertas, «En curso» and «Anteriores», each with its phase and closing date. A Conversación that stored no Licitación is not listed. A Licitación reads «En revisión final» only once its amount is confirmed and nothing blocks publishing, the same rule that makes the last Paso wait for the buyer. An account with none lands in an empty conversation, as before. A row and the workspace header take the Licitación's name once it has one, since the first message names the conversation and 0046 sends that message on its own.

**The technical review opens from the Bases técnicas.** The Bases técnicas are a document of the tree, and «Revisar Bases técnicas» sits in that document while the Licitación is a draft. The Ficha no longer offers it.

## Left out of the demo

The demos simulate interactions the platform has no contract for yet. These stay out:

- Voice, which [#72] owns.
- The floating avatar.
- The text-selection menu, the inline editor and the context picker. The platform has no contract for sending a passage to the agent as context.
- The proposal cards and the confirmation card. 0038, 0039 and 0044 keep every confirmation as an explicit control in the place that owns it, so nothing in the plan, the tree, the Historial or the graph confirms an amount, publishes, chooses a tender or sends an Oferta.

## Considered options

- Store the plan's state per document. Rejected because a stored state drifts from the data it describes and needs its own migrations, and 0033 already rejected a stored state machine for the same reason.
- Build the Historial from the conversation's messages only. Rejected because decisions, confirmations and Versiones live outside the messages.
- Filter one combined view per role. Rejected because a forgotten filter leaks, while a side that never receives the data cannot.

## Consequences

A rule change to a Paso changes every open workspace at its next read, with no migration.

The Historial stays short until 0032 lands. An Oferta prepared by Bob without Citas shows few entries.

The graph's nodes and edges are as many as the documents' sections and Citas. A Licitación with many clauses draws a dense graph.

[#69]: https://github.com/kairos-engineering/bob-platform/issues/69
[#72]: https://github.com/kairos-engineering/bob-platform/issues/72
