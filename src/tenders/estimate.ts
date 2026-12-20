import type { DocumentText } from "../shared/contracts";
import type { Need } from "./history";
import type { TenderDocument, TenderStatus } from "./schema";
import {
  assessPrices,
  pricingInputs,
  PricingError,
  reviewPrice,
  type Lookup,
  type Study,
} from "./reference-prices";
import { budgetReport } from "./reference-budget";
import { buildCosting, reviewYield } from "./yields";

type Draft = {
  id: string;
  status: TenderStatus;
  need: Need | null;
  data: TenderDocument;
};
type Conversation = { ownerId: string; id: string };
type Repository = {
  load: (chat: Conversation) => Promise<Draft | null>;
  save: (
    chat: Conversation,
    basis: Draft,
    change: { part: "costing"; value: NonNullable<Draft["data"]["costing"]> },
    signal: AbortSignal,
  ) => Promise<void>;
};
type Action =
  | { kind: "estimate"; files: DocumentText[]; lookup: Lookup }
  | { kind: "price" | "yield"; id: string; value: number; on: string };

function decide(draft: Draft, action: Action, by: string, process: string) {
  const previous = draft.data.costing?.study;
  if (action.kind === "estimate")
    return assessPrices(
      pricingInputs(action.files, process),
      action.lookup,
      previous,
    );
  if (previous?.process !== process)
    throw new PricingError("Primero revisa los precios del proceso.");
  const review = { price: reviewPrice, yield: reviewYield }[action.kind];
  return review(previous, action.id, action.value, { on: action.on, by });
}

export async function estimate(
  repository: Repository,
  chat: Conversation,
  action: Action,
  signal: AbortSignal,
) {
  const draft = await repository.load(chat);
  if (!draft?.need || draft.status !== "draft")
    throw new PricingError("Necesitas una Recompra en borrador.");
  const study: Study = await decide(
    draft,
    action,
    chat.ownerId,
    draft.need.previousTender,
  );
  const costing = buildCosting(draft.data, study);
  await repository.save(
    chat,
    draft,
    { part: "costing", value: costing },
    signal,
  );
  return {
    costing,
    items: draft.data.items ?? [],
    report: budgetReport(draft.data, costing),
  };
}
