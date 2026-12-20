# The buyer calibrates the rubric on a synthetic offer in Revisión final

_Accepted 2026-12-19. Builds on [0061](0061-buyer-defines-the-technical-rubric.md) and [0065](0065-buyer-edits-the-tie-break-rule.md)._

KAI drafts the Criterios and the rubric but never scored an offer, so the buyer could not check whether the experience rule and the methodology weights give the intended result before publishing. The brief's calibration case (K13) had no capability to test.

Revisión final of a draft now offers «Calibrar la pauta con una oferta ficticia». It loads the brief's synthetic case: three contracts, eight methodology sub-categories and a price score of 90. The buyer edits the general weights, the sub-category weights and their 0, 50 or 100 grades, and restores the example.

Experience counts the unique months of the contracts that meet every comparability rule: duration, amount and the required tasks. Months shared by two contracts count once. The score is 100 × months ÷ the full-score months, capped at 100. Methodology is computed first with its own weights. The total weighs price, experience and methodology without rounding intermediate steps. With the example, 42 months score 70, methodology 77,5 and the total 80,625. Raising training from 50 to 100 gives 82,5 and 82,375.

Each weight level must be whole positive percentages that sum 100. Otherwise the calibration names the level and its sum and returns no score. It never spreads the missing remainder.

The calibration runs in the browser on the synthetic data only. It writes nothing, does not change the Criterios, the rubric or the tie-break, and never grades a real offer, ranks bidders or awards. Ranges, required tasks and the 60-month cap are a proposal to validate for each tender. KAI has no tool for it.
