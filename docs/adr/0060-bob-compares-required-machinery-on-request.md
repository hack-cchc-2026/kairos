# Bob compares the machinery a tender requires on the person's request

_Proposed 2026-12-19. Keeps [0021](0021-requisites-stay-pending-until-the-person-confirms.md) and [0019](0019-viability-verdicts-computed-by-rules.md) unchanged. Extends [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md), where `technical-analyst` maps a technical Requisito to Ficha facts._

B4 asks to contrast two machines a tender requires with the one excavator a company declares. The tender publishes that requirement as the text of a Requisito. Under 0021 code cannot tell whether a fact fulfills a text, so the Requisito stays pending with the cited machinery and the person decides. Nothing showed the person the numbers side by side.

**The person states the number; Bob counts the Ficha.** «Compara la maquinaria: la licitación pide 2 excavadoras» runs one command in the Oferta's conversation. Code adds up the machines of that kind the Ficha declares, owned or leased, without accents or case, and replies with the count, each declared machine quoted with its path, and the difference. The number of the tender is the one the person typed. Code never reads it from the Requisito.

**It decides nothing and writes nothing.** The reply says the comparison is orientative and that the Requisito stays pending. No verdict, check or part of the Oferta changes, so the figure stays in that conversation and never reaches another Licitación (0020). The command runs before the model in every mode. It answers only in a conversation with an Oferta of the person asking; any other conversation gets a request to choose a tender first.

## Considered options

- A computed rule on the published Requisito. Rejected because it contradicts 0021: a reading of text would decide the technical area.
- Publishing required machinery as structured data in the Licitación. Not taken here because it changes KAI's published format. It remains the path to a computed rule, with its own decision.
- Storing the person's number in the Oferta. Rejected because a stored figure would need a writer and a part under 0033, and it is only a working note.

## Consequences

The match is by name: «excavadoras» also counts a «Retroexcavadora». The reply quotes every machine it counted, so the person sees which ones before deciding.

## Reproduce

Run `npm test -- tests/machinery.test.ts tests/viability.test.ts` and `npm run test:postgres -- tests/machinery-command.postgres.test.ts` against an isolated PostgreSQL server.
