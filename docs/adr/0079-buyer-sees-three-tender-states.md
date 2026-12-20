# The buyer sees three states of a Licitación

_Accepted 2026-12-19. Builds on [0034](0034-clean-architecture-and-crap-limit.md), where a Licitación is borrador or publicada._

The Ficha labelled every draft «Licitación en borrador · solo lectura» and every published tender «Licitación publicada · solo lectura». K18 asks for the states the buyer works through: preparing the draft, reviewing it before publication and published. «Solo lectura» was also wrong for a draft the buyer can still change.

The Ficha now shows «En preparación», «En revisión final» or «Publicada». The stored status stays `draft` or `published`, as in 0034. A published tender always reads «Publicada». A draft reads «En revisión final» inside the Revisión final view (`/chat/review`), which passes that phase to the Ficha, and «En preparación» everywhere else. The phase comes from the view, so reopening the review URL shows it again, and nothing new is stored.

Publication rules do not change.

## Reproduce

Run `npx vitest run tests/ficha-status.test.ts`.
