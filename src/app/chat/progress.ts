import type { SubagentId } from "@/shared/agents";

const delegated = {
  "history-analyst": "Revisando la Licitación anterior",
  "budget-estimator": "Estimando precios de insumos",
  "bases-writer": "Redactando las Bases",
  "consistency-reviewer": "Revisando la coherencia de las Bases",
  "legal-analyst": "Revisando el área legal",
  "financial-analyst": "Revisando el área económica",
  "technical-analyst": "Revisando el área técnica",
  "buyer-advocate": "Revisando como comité evaluador",
  "bidder-advocate": "Revisando costos y compromisos",
} satisfies Record<SubagentId, string>;

const phrases = new Map(
  Object.entries({
    ...delegated,
    readPages: "Leyendo los adjuntos",
    searchPages: "Buscando en los adjuntos",
    cite: "Verificando las citas",
    createDraft: "Redactando el borrador",
    reviseDraft: "Actualizando el borrador",
    createDocument: "Redactando el borrador",
    reviseDocument: "Actualizando el borrador",
    registerNeed: "Registrando el requerimiento",
    readTender: "Leyendo la Licitación",
    readClauses: "Leyendo las cláusulas",
    proposeClause: "Proponiendo una cláusula",
    readStatedFacts: "Leyendo los datos de los adjuntos",
    reconstructTender: "Reconstruyendo la Licitación anterior",
    estimatePrices: "Comparando precios de insumos",
    planProcess: "Calculando el Tramo y el Cronograma",
    draftSections: "Redactando las Bases",
    findTenders: "Buscando Licitaciones publicadas",
    readOffer: "Leyendo la Oferta",
    readCompanyProfile: "Leyendo la Ficha de empresa",
    assessViability: "Evaluando la Viabilidad",
    recordViability: "Guardando la Viabilidad",
    fillAnnexes: "Completando los anexos",
    writeTechnicalOffer: "Redactando la Oferta técnica",
    recordDoubts: "Anotando las dudas",
    searchPrice: "Buscando Precios publicados",
    readApu: "Leyendo el APU",
    writeApuStructure: "Armando la Cubicación",
    priceSupplies: "Poniendo precio a los insumos",
    readReviewMaterial: "Leyendo la Oferta para revisarla",
    recordReview: "Guardando el informe de revisión",
  }),
);

const subagentPrefix = /^.* · /;

export function progressLabel(activity: string) {
  return (
    phrases.get(activity.replace(subagentPrefix, "")) ??
    "Trabajando en tu solicitud"
  );
}
