# Match complete tender codes in registered filenames

2026-12-20. [#161](https://github.com/kairos-engineering/bob-platform/issues/161). Extends [0181](0181-start-a-tender-from-a-registered-one.md).

Searching for a substring let a file for `12345-96-LR26` register `2345-96-LR26` and supply pages for the wrong Licitación. The catalog and the first message now use the same case-insensitive match. A letter or digit immediately before or after the code disqualifies that occurrence. Filename edges, spaces and punctuation, including hyphens and underscores, delimit a code.

KAI still takes the latest processed copy of each distinct filename in the buyer's own conversations. This rule applies only to the explicit choice in «Nueva licitación». [Recovery by message](0177-recover-prior-case-materials.md) still reads page text.
