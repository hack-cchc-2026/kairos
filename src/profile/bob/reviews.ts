import { z } from "zod";
import { defineTool, type Caller, type ToolContext } from "../schemas";
import {
  material,
  committeeOffer,
  companyOffer,
  reportInput,
  reviewOf,
  type Material,
} from "../../offers/reviews";
import { review } from "../../offers/schema";
import { Problem } from "../../server/files";
import { offerOfConversation } from "../../server/offer-thread";
import { readPublishedTender } from "../../server/tender-store";
import { readCompanyProfile } from "../../server/company-store";
import { saveReview } from "../../server/offer-store";
import { refusal, refusing } from "./tools";

// Each delegation gets a fresh caller shared only by its tools.
const started = new WeakSet<Caller>();
function begin(caller: Caller) {
  if (started.has(caller))
    throw new Problem(409, "Cada delegación revisa una sola lectura.");
  started.add(caller);
}
const reads = new WeakMap<
  Caller,
  { id: string; ownerId: string; conversationId: string; snapshot: Material }
>();
async function read({ caller, conversation }: ToolContext) {
  if (caller.agent !== "bob")
    throw new Problem(403, "Solo Bob puede delegar esta revisión.");
  begin(caller);
  const offer = await offerOfConversation(conversation.id);
  if (!offer || offer.ownerId !== conversation.ownerId)
    throw new Problem(404, "Oferta no disponible.");
  const { tender } = await readPublishedTender(offer.tenderId);
  const { id, ownerId, revision, data } = offer;
  let snapshot: Material;
  switch (caller.subagent) {
    case "buyer-advocate":
      snapshot = {
        part: "buyerReview",
        revision,
        tender,
        offer: committeeOffer(tender, data),
      };
      break;
    case "bidder-advocate":
      snapshot = {
        part: "bidderReview",
        revision,
        tender,
        company: await readCompanyProfile(ownerId),
        offer: companyOffer(data),
      };
      break;
    default:
      throw new Problem(403, "Solo un revisor puede leer estos antecedentes.");
  }
  reads.set(caller, { id, ownerId, conversationId: conversation.id, snapshot });
  return snapshot;
}

export const readReviewMaterial = defineTool({
  name: "readReviewMaterial",
  description:
    "Lee los datos autorizados de la Licitación y la Oferta para tu revisión. Usa índices desde cero en listas.",
  input: z.strictObject({}),
  output: z.union([material, refusal]),
  execute: (_, context) => refusing(() => read(context)),
});
export const recordReview = defineTool({
  name: "recordReview",
  description:
    "Guarda tu informe sobre lo leído. Cada Hallazgo lleva un id único en minúsculas, descripción y rutas exactas (p. ej. tender.requisites.0). Envía findings vacío si no hay riesgos.",
  input: reportInput,
  output: z.union([review, refusal]),
  execute: (input, { caller, conversation, runId, signal }) =>
    refusing(async () => {
      const read = reads.get(caller);
      if (
        !read ||
        read.conversationId !== conversation.id ||
        read.ownerId !== conversation.ownerId
      )
        throw new Problem(409, "Lee la Oferta antes de revisarla.");
      const value = reviewOf(read.snapshot, input);
      reads.delete(caller);
      return saveReview({
        id: read.id,
        ownerId: read.ownerId,
        writer: caller.subagent ?? caller.agent,
        part: read.snapshot.part,
        review: value,
        runId,
        signal,
      });
    }),
});
