import type { DemoTurn } from "..";
import { machineryContrast, machineryRequest } from "../../offers/machinery";
import { readCompanyProfile } from "../../server/company-store";
import { offerOfConversation } from "../../server/offer-thread";

const unchosen =
  "Elige una licitación en «Licitaciones publicadas» antes de comparar la maquinaria.";

function shortfall(difference: number) {
  if (difference < 0)
    return "Te faltarían " + -difference + " respecto de lo que indicas.";
  return difference === 0
    ? "Declaras exactamente lo que indicas."
    : "Declaras " + difference + " más de lo que indicas.";
}

// «Compara la maquinaria: la licitación pide 2 excavadoras.» A private,
// orientative count for this Oferta's conversation. It writes nothing, so the
// figure stays in this conversation and never reaches another Licitación
// (ADR 0060).
export const machineryCommand: DemoTurn = async (input) => {
  const request = machineryRequest(input.text);
  if (request === undefined) return;
  if (request === null)
    return {
      text: "Indica cuántas máquinas pide la licitación con un número entero, por ejemplo «Compara la maquinaria: la licitación pide 2 excavadoras».",
      refs: [],
    };
  const offer = await offerOfConversation(input.conversationId);
  if (offer?.ownerId !== input.ownerId) return { text: unchosen, refs: [] };
  const contrast = machineryContrast(
    await readCompanyProfile(input.ownerId),
    request,
  );
  const declared =
    contrast.facts.length > 0
      ? "Tu Ficha declara " +
        contrast.declared +
        ": " +
        contrast.facts
          .map((fact) => fact.quote + " (" + fact.path + ")")
          .join("; ") +
        "."
      : "Tu Ficha no declara " + request.equipment + ".";
  return {
    text: [
      "Indicas que la licitación pide " +
        request.quantity +
        " " +
        request.equipment +
        ".",
      declared,
      shortfall(contrast.difference),
      "Es una comparación orientativa: no cambia la Viabilidad y el Requisito publicado sigue pendiente hasta que lo confirmes.",
    ].join("\n"),
    refs: [],
  };
};
