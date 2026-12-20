import type { TenderDocument } from "../src/tenders/schema";
export const scope = "Limpiar solo el tramo A";
export const extension = "Limpiar toda la quebrada";
export const correction = " con retiro de residuos al final de cada jornada";
export const disposal = "Llevar los residuos al depósito autorizado.";
export function technicalDraft(attachmentId: string) {
  const citation = { attachmentId, page: 2, quote: disposal };
  return {
    requirement: { objective: "Mantener el cauce", scope, exclusions: [] },
    previousTender: {
      code: "1111-11-LP25",
      publishedOn: "2025-01-01",
      awardedOn: "2025-02-01",
      estimatedAmount: 1,
      awardedAmount: 1,
      unitAmounts: 1,
      bidders: 1,
      forumQuestions: [],
      background: [],
      bases: {
        technical: [
          { title: "Alcance", text: extension },
          { title: "Retiro", text: disposal },
        ],
      },
    },
    sources: {
      "previousTender.bases.technical.0.text": {
        attachmentId,
        page: 1,
        quote: extension,
      },
    },
    bases: {
      administrative: [],
      technical: [
        {
          id: "t1",
          title: "Alcance",
          text: scope,
          origin: { kind: "requirement" },
        },
        {
          id: "t2",
          title: "Retiro",
          text: disposal,
          origin: { kind: "previous-tender", citation },
        },
        {
          id: "t3",
          title: "Control",
          text: "Registrar el retiro.",
          origin: { kind: "previous-tender" },
        },
      ],
    },
  } satisfies TenderDocument;
}
