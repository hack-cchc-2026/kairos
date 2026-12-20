import type { Ficha, Thread } from "@/shared/contracts";
import type { OfferView } from "@/server/offer-thread";
import type { TechnicalView } from "@/server/technical-store";
import { api, checked } from "./network";

// What the account may read of one conversation, which the workspace derives
// its plan, documents and history from.
export type Parts = {
  thread: Thread;
  offer: OfferView | null;
  technical: TechnicalView | null;
};

export const needsEvaluation = (offer: OfferView | null, thread: Thread) =>
  offer !== null &&
  thread.messages.length === 0 &&
  !offer.data.legalViability &&
  !offer.data.economicViability &&
  !offer.data.technicalViability;

// The buyer's technical review exists while the Licitación is a draft with
// technical Bases.
export const reviewable = (ficha: Ficha | null) =>
  ficha?.status === "draft" && ficha.technicalConversation !== undefined;

async function technicalOf(id: string) {
  const response = await api.conversations[":id"].technical.$get({
    param: { id },
  });
  return response.ok ? await response.json() : null;
}

// The same reads the page makes on the server, after a turn or a save.
export async function load(id: string, supplier: boolean): Promise<Parts> {
  const param = { param: { id } };
  const thread = await (
    await checked(api.conversations[":id"].$get(param))
  ).json();
  const offer = supplier
    ? await (await checked(api.conversations[":id"].offer.$get(param))).json()
    : null;
  const technical =
    !supplier && reviewable(thread.tender) ? await technicalOf(id) : null;
  return { thread, offer, technical };
}
