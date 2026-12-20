# Start both roles in Mis licitaciones and keep navigation on the left

This updates the entry point and terminology of [0086](0086-workspace-derived-from-what-the-account-reads.md). A first login used to skip the list. Suppliers had to discover a separate catalog before they could open an offer.

After sign-in, `/chat` always shows the account's list. An empty account can start work from that page. Only suppliers see «Disponibles para postular». It uses the same published summaries as the catalog and omits offers already open for that supplier. «Preparar oferta» uses the existing offer transaction. Loading the list creates nothing.

The left menu holds project navigation and access to the account. On narrow screens the plan opens in a left sheet. The document stays in the center and the chat sits on the right when both fit. Returning to the list works before the first message. The existing navigation lock protects unsaved edits and pending replies.

«Actividad» opens the saved facts for this project in a central tab. Bob can identify an offer revision by its part, author and time from [0092](0092-offer-history.md). Historical document contents stay on the server. «Progreso» labels the transient notice during a reply. The stream event remains `activity`, so existing clients can still consume it.
