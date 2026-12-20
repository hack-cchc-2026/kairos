# Single glossary with a section per context

_Accepted 2026-12-19 for [#86](https://github.com/kairos-engineering/bob-platform/issues/86). Modifies [0013](0013-domain-in-three-contexts.md)._

ADR 0013 split the vocabulary into three contexts and kept one glossary per context: `GLOSSARY.md` for Plataforma, `src/tenders/GLOSSARY.md` for Preparación de licitaciones and `src/offers/GLOSSARY.md` for Preparación de ofertas. `GLOSSARY-MAP.md` linked them and recorded what crosses between them. Looking up a term meant opening the map, then the right file, then following links between files.

The vocabulary now lives in one `GLOSSARY.md`. Each context keeps its own section, so a term still belongs to exactly one context. The relations from the map open the file as «Relaciones entre contextos». `GLOSSARY-MAP.md` and the two glossaries under `src/` are removed.

The three contexts, their aggregates and their code boundaries from 0013 stay as they are. Only the glossary's file layout changes. 0013 argued that one shared glossary would blur who owns each term. The per-context sections keep that ownership visible without separate files.

Hallazgo was defined twice, once per context. It now has one entry under the shared terms, with its meaning in a Licitación and in an Oferta. KAI's Hallazgos still do not cross to Bob.

## Consequences

- Agents and people read one file. The repository skills point to `GLOSSARY.md`.
- [0030](0030-organizations-own-tenders-and-offers.md), [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md) and [0046](0046-bob-demo-prepares-by-area-before-the-adversarial-review.md) name `GLOSSARY-MAP.md`. Read those references as «Relaciones entre contextos» in `GLOSSARY.md`.
- A new term goes into the section of the context that owns it. A term used by both agents goes under «Términos compartidos por KAI y Bob».
