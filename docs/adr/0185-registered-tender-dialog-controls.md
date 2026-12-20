# Keep the registered tender dialog usable on phones

2026-12-20. [#161](https://github.com/kairos-engineering/bob-platform/issues/161). Extends [0181](0181-start-a-tender-from-a-registered-one.md).

The dialog opens outside the workspace in a portal, so the workspace's mobile button sizes did not reach it. Below 700 px, «Volver» and «Cerrar» have touch targets of at least 44 px. The dialog reserves space beside its heading for the close button and gives it the accessible name «Cerrar» at every width.

The dialog uses its own `DialogClose` so other dialogs keep their current controls. Closing it returns focus to «Nueva licitación» in «Cuenta». A second Escape closes «Cuenta».
