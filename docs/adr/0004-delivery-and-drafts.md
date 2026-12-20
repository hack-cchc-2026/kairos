# Delivery and drafts

_Accepted 2026-12-18 for the standalone scaffold._

A POST streams events while the server stages text. The final transaction verifies the active run and expected draft version. One active run per conversation and a unique request ID prevent duplicate admission. A provider timeout can still have a cost. Files retain page text only, so downloads reproduce draft text rather than original page formatting.
