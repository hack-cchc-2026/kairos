import type { DemoTurn } from "..";
import { planQuestion, planSummary } from "../work-plan";
import { supplierSnapshot } from "./tools";

const aboutOffer =
  /^¿?(?:c[oó]mo va (?:mi|la) oferta|(?:estado|avance) de (?:mi|la) oferta|qu[eé] falta para enviar (?:mi|la) oferta)[?.!]?$/iu;

export const offerPlanCommand: DemoTurn = async (input, signal) => {
  const text = input.text.trim();
  if (!planQuestion.test(text) && !aboutOffer.test(text)) return;
  signal.throwIfAborted();
  const saved = await supplierSnapshot({
    id: input.conversationId,
    ownerId: input.ownerId,
  });
  if (!saved)
    return {
      text: "Elige una licitación publicada para abrir tu Oferta y consultar su plan.",
      refs: [],
    };
  return { text: planSummary(saved.plan, true), refs: [] };
};
