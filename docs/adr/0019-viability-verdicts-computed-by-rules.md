# Viability verdicts are computed by rules, not by the model

_Accepted 2026-12-19. Extends [0014](0014-one-subagent-per-responsibility.md) and [0018](0018-tender-and-offer-parts-and-publishing-rules.md)._

The Viabilidad of an Oferta is a list of checks in three areas, economic, technical and legal. Each check cites a published datum of the Licitación by its path, such as `general.buyer.region` or `requisites.r2`, and the Ficha de empresa fact that answers it, such as `regions` or `experience.e1`, each with its exact quote. A check is met, pending or unmet. Code derives the verdict of each area from its checks and the recommendation from the three verdicts: any unmet check makes the area not viable and the recommendation decline, any pending check leaves it viable with pending items. There is no score.

Three rules are computed in code: the Presupuesto disponible against the company's amount range, the region of the Licitación against the company's regions, and each legal document's expiry against the closing date. Only these rules can produce an unmet check. The `viability-analyst` maps each Requisito to the Ficha facts that prove it and drafts the reason of each area. A Requisito with no fact that exists in the Ficha stays pending, and a fact path the Ficha does not hold is ignored and reported back. The quotes come from the stored data, never from the model.

## Considered options

- The model decides each verdict and the recommendation. Rejected because a refusal or an approval would rest on text nobody can recompute, and the brief asks for the computable rules to be deterministic.
- Structured thresholds in every Requisito, such as a minimum number of similar services, so code checks all of them. Rejected for this delivery: the published Requisitos are text, and their format belongs to KAI.
- Citing a Requisito by its id only. Rejected because the region and the budget are published data of the Licitación, not Requisitos, and the check must still cite them.

## Consequences

The analyst can mark a textual Requisito as met by citing a real fact that does not satisfy it, such as two similar services where the Requisito asks for three. The person sees each citation next to the Requisito and decides. A new computable rule is a new entry in the rule list with its own test.
