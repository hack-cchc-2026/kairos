import { z } from "zod";
import { isPending } from "./costing";
import { tieBreak as draftedTieBreak } from "./drafting";
import { Rejected, applyTenderWrite } from "./rules";
import { text, type TenderDocument } from "./schema";

export const tieBreakEdit = z.strictObject({
  baseRevision: z.number().int().nonnegative(),
  // null removes the rule: drafting can go on, publishing cannot.
  text: text.nullable(),
});
export type TieBreakEdit = z.infer<typeof tieBreakEdit>;

// The saved rule, or the drafting rule as a proposal when none is saved.
export function proposedTieBreak(data: TenderDocument) {
  const saved = data.criteria?.tieBreak;
  return saved === undefined || isPending(saved) ? draftedTieBreak : saved;
}

export function withTieBreak(data: TenderDocument, rule: string | null) {
  const criteria = data.criteria;
  if (!criteria) throw new Rejected(409, "Aún no hay Criterios de evaluación.");
  return applyTenderWrite({ status: "draft", data }, "user", {
    part: "criteria",
    value:
      rule === null
        ? { items: criteria.items }
        : { items: criteria.items, tieBreak: rule },
  });
}
