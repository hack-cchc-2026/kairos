# The case guide, a Base Tipo check and one query per omission to the demo contact

_Accepted 2026-12-19. Builds on [0029](0029-consistency-review-as-pure-rules-citing-by-element-id.md) and [0053](0053-bases-draft-from-cited-previous-clauses.md)._

K12 asked KAI to contrast the administrative Bases with the 12 numerales of the case guide, keep an applicable Base Tipo intact and ask the single contact of the demo once per omission. No rule covered any of the three.

`src/tenders/bases-guide.ts` adds three pure operations on synthetic data. `reviewGuide` gives each numeral one state from the decisions recorded for it: covered when its section has content, title-only when the section has a title and no text, not-applicable when a reason justifies it, and a gap otherwise. Each numeral carries the section and pages of the previous tender's Bases in the demo case. `basesStart` returns the Base Tipo whose services include the tender's service with its PDF unchanged and only the Anexos editable, or a draft when none applies. `askContact` adds one open query per new omission and ignores an omission already asked. `answerContact` closes only the answered point, and `openHolds` lists the points still open.

The guide is the case's review aid, not validated regulation. The person responsible confirms its validity, applicability and source before a numeral is treated as mandatory. The guide's states are therefore never Hallazgos that block: as 0029 decides, no reading of prose refuses a publication. A Pendiente the bases-writer records still blocks through the publish gate of 0018, so a pending fine keeps the draft editable and unpublishable.

These operations are not yet called by KAI's tools or a screen. Wiring them needs a later decision on where the decisions and queries are stored.
