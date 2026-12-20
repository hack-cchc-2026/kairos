# Recognize headings in archived pages

2026-12-20. [#14](https://github.com/kairos-engineering/bob-platform/issues/14). Extends [0177](0177-recover-prior-case-materials.md).

An archived page can start with a historical notice, a source label and a PDF filename before the printed page number. KAI now skips that header when locating the heading. It keeps all three lines in the editable copy. A reference to an annex farther down the page stays inside its section.

Some existing drafts store one block per page and cite only a short passage. When that citation has no heading, KAI reads the start of the saved page. Opening the tree leaves the draft and its source unchanged.
