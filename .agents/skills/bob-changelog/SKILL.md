---
name: bob-changelog
description: Update or review Bob Platform's Unreleased entries when preparing any PR, reviewing a diff, or maintaining CHANGELOG.md.
---

# Record changes in Bob Platform

Compare the full PR diff against [Unreleased](../../../CHANGELOG.md#unreleased). Include changes that affect users, operators or developers, such as a new KAI or Bob capability, a changed API contract, a required migration or a new setup command.

1. Add or update a concise English bullet in the same PR. Describe who sees the change, when it applies and any action they need to take. Distinguish server support from features available in the UI.
2. Group entries under `Added`, `Changed`, `Fixed`, `Deprecated`, `Removed` or `Security`. Create only sections with entries. Combine bullets that describe the same outcome.
3. End the bullet with the related issue reference, such as `[#13]`. Reuse its link definition or add it once at the end of the file. Check that links and commands resolve.
4. For internal refactors, tests or maintenance with no observable impact, leave the changelog unchanged and explain why in the PR description.

During review, check each observable outcome against the entry. Flag missing required entries as blocking. Preserve unrelated entries and released history. Updating the changelog does not authorize a version bump, tag or release.
