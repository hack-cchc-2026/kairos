# Each Oferta has its own conversation

_Accepted 2026-12-19. Extends [0015](0015-one-postgresql-schema-per-agent.md), [0016](0016-subagents-run-behind-a-server-delegate-tool.md) and [0018](0018-tender-and-offer-parts-and-publishing-rules.md)._

The person chooses a published Licitación from the list of published tenders. That action, not Bob, opens the Oferta and a conversation bound to it: `bob.offers.conversation_id` points to the conversation, one Oferta per conversation. Choosing the same Licitación again returns the same Oferta and conversation.

The engine passes the conversation in the context of every tool call, next to the caller. Bob's tools find the Oferta, its Licitación and the owner's Ficha de empresa through that conversation. No tool takes an Oferta or a Licitación id from the model, so a subagent can only read and write the Oferta of the conversation it runs in, under the writer the engine set.

## Considered options

- Tools that take the Oferta id as an argument and check its owner. Rejected because the model would choose which Oferta to write, and an injected instruction could point it at another one of the same owner.
- One conversation for every Oferta of the account. Rejected because each Oferta answers a different Licitación, and their context would mix in one history.
- A link table between conversations and offers. Rejected as an extra join for a one-to-one relation that the Oferta can hold.

## Consequences

A conversation started with "Nuevo chat" has no Oferta. Bob can still talk there, but its subagents have nothing to read or write until the person chooses a Licitación.
