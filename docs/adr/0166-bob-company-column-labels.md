# Match missing company data against the full published column label

Extends [0156](0156-bob-company-row-gaps.md). The [Anexo fill](0022-annexes-filled-by-ficha-path.md) can use a published label as a lookup key. A period can be part of a label such as `N.º de serie`. The separator in `Año · fabricación del equipo` also appears between parts of the displayed location.

For a table cell, use the column label at its path in the published Licitación. Recognize a single identifier or the full label, ignoring case. Preserve other text, including a partial label or a supplier's added explanation. The cell, submission blockers, and work plan share this display rule. The stored Pendiente and review status stay unchanged.
