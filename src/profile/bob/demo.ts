// Bob without a model (AGENT_MODE=demo): each step runs the tool its analyst
// would call, as that analyst, so the server applies the same permissions,
// formats and rules as in a live turn. Nothing here writes a result directly.
import { preparation } from "../../offers/stages";
import { submitIssues } from "../../offers/rules";
import { demoReviews } from "./demo-reviews";
import type { DemoTurn } from "..";
import { noPaidCalls, type Caller, type ToolContext } from "../schemas";
import { standaloneDocument } from "../../server/document-intent";
import { offerOfConversation } from "../../server/offer-thread";
import { readPublishedTender } from "../../server/tender-store";
import { readCompanyProfile as readCompany } from "../../server/company-store";
import { clp, type CompanyProfile } from "../../offers/company";
import {
  calibration,
  economicLines,
  economicTotal,
} from "../../offers/pricing";
import {
  recommendationOf,
  viabilityParts,
  type Area,
} from "../../offers/viability";
import type { AnnexFill } from "../../offers/fill";
import type { OfferDocument, ViabilityCheck } from "../../offers/schema";
import { findPending } from "../../tenders/rules";
import type { PublicTender } from "../../tenders/schema";
import {
  assessViability,
  fillAnnexes,
  priceSupplies,
  recordDoubts,
  recordViability,
  writeApuStructure,
  writeTechnicalOffer,
  refusal,
} from "./tools";

type Analyst = "legal-analyst" | "financial-analyst" | "technical-analyst";
type Act = (
  subagent: Analyst | "buyer-advocate" | "bidder-advocate",
  step: string,
) => ToolContext;
type Offer = NonNullable<Awaited<ReturnType<typeof offerOfConversation>>>;
type Draft = {
  conversationId: string;
  offer: Offer;
  tender: PublicTender;
  company: CompanyProfile;
};

const reply = (...lines: string[]) => ({ text: lines.join("\n"), refs: [] });

const analysts = [
  ["legal-analyst", "legal"],
  ["financial-analyst", "economic"],
  ["technical-analyst", "technical"],
] as const satisfies readonly (readonly [Analyst, Area])[];

const areaLabels = {
  legal: "Legal",
  economic: "Económica",
  technical: "Técnica",
} as const satisfies Record<Area, string>;

const verdictLabels = {
  viable: "Viable",
  "viable-with-pending": "Viable con pendientes",
  "not-viable": "No viable",
} as const;

const recommendationLabels = {
  participate: "Participar",
  "participate-with-pending": "Participar con pendientes",
  decline: "No participar",
} as const;

// One check in the words of the reason the analyst records.
function checkNote({ status, tender, company }: ViabilityCheck) {
  if (tender.path === "schedule.closing" && company)
    return "renueva " + company.quote + ": vence antes del cierre";

  if (status === "unmet")
    return `«${tender.quote}» no calza con ${company?.quote ?? "la Ficha"}`;

  return company
    ? `confirma «${tender.quote}» con ${company.quote}`
    : `confirma «${tender.quote}»: la Ficha no tiene un dato que lo respalde`;
}

// The reason starts from the computed verdict and names every open check.
export function areaReason(assessment: {
  verdict: keyof typeof verdictLabels;
  checks: ViabilityCheck[];
}) {
  const open = assessment.checks.filter((check) => check.status !== "met");
  const label = verdictLabels[assessment.verdict];

  return open.length === 0
    ? label + ": se cumple cada chequeo."
    : label + ": " + open.map(checkNote).join("; ") + ".";
}

async function assessAndRecord(act: Act, subagent: Analyst) {
  const assessed = await assessViability.run(
    { evidence: [] },
    act(subagent, "assessViability"),
  );

  if ("refused" in assessed) return assessed.refused;

  const recorded = await recordViability.run(
    { evidence: [], reason: areaReason(assessed) },
    act(subagent, "recordViability"),
  );

  return "refused" in recorded ? recorded.refused : null;
}

function areaLines(data: OfferDocument) {
  return analysts.map(([, area]) => {
    const part = data[viabilityParts[area]];

    return part
      ? `${areaLabels[area]} · ${part.reason}`
      : `${areaLabels[area]} · Sin resultado todavía.`;
  });
}

// The three areas assess the same tender at once. The recommendation is the
// one the server computes from the three stored areas.
async function evaluate(act: Act, draft: Draft) {
  const refused = await Promise.all(
    analysts.map(([subagent]) => assessAndRecord(act, subagent)),
  );
  const stored = await offerOfConversation(draft.conversationId);
  const data = stored?.data ?? {};
  const recommendation = recommendationOf(data);

  return reply(
    `Evalué «${draft.tender.general.name}» por área.`,
    recommendation
      ? "Recomendación: " + recommendationLabels[recommendation] + "."
      : "Todavía no hay recomendación: falta el resultado de un área.",
    ...areaLines(data),
    ...refused.flatMap((reason) => (reason ? [reason] : [])),
    "Si decides participar, pídeme que prepare el borrador de la Oferta.",
  );
}

const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("²", "2")
    .replaceAll("³", "3");

const identityByLabel = [
  ["razon social", "identity.legalName"],
  ["rut", "identity.rut"],
  ["representante", "identity.legalRepresentative"],
  ["telefono", "identity.phone"],
] as const;

// The identity fact of the Ficha a published field asks for, by its label.
export function identityPathOf(label: string) {
  const words = plain(label);
  if (words.includes("rut") && words.includes("representante")) return null;

  return identityByLabel.find(([key]) => words.includes(key))?.[1] ?? null;
}

type Annex = PublicTender["annexes"][number];

function annexFills(annex: Annex): AnnexFill[] {
  return annex.fields.flatMap((field): AnnexFill[] => {
    if (field.type === "table") return [];

    const path = identityPathOf(field.label);
    const at = { annexId: annex.id, fieldId: field.id };

    return path
      ? [{ ...at, from: "ficha", path }]
      : [{ ...at, from: "pending", reason: "Lo completa la persona." }];
  });
}

// Legal fills one Anexo: the first one that asks for the company's identity.
async function fillOneAnnex(act: Act, draft: Draft) {
  const annex = draft.tender.annexes.find((candidate) =>
    candidate.fields.some((field) => identityPathOf(field.label) !== null),
  );

  if (!annex) return "Legal no encontró un Anexo de identificación.";

  const result = await fillAnnexes.run(
    { fills: annexFills(annex) },
    act("legal-analyst", "fillAnnexes"),
  );

  if ("refused" in result) return result.refused;

  const filled = result.annexes[annex.id] ?? {};
  const open = annex.fields.flatMap((field) => {
    const value = filled[field.id];

    return value === undefined || findPending(value).length > 0
      ? [field.label]
      : [];
  });

  return (
    `Legal completó el Anexo «${annex.title}» desde la Ficha de empresa y conservó los campos que ya tenían valor.` +
    (open.length > 0 ? " Pendiente: " + open.join(", ") + "." : "")
  );
}

// A section drafted only from what the Ficha accredits, or pending without it.
export function sectionText(company: CompanyProfile) {
  const machinery = (company.machinery ?? []).map(
    (item) => `${item.quantity} × ${item.equipment}`,
  );
  const services = (company.experience ?? []).map((item) => item.service);

  if (machinery.length === 0 && services.length === 0) return null;

  return [
    machinery.length > 0
      ? "Ejecutamos el servicio con la maquinaria acreditada: " +
        machinery.join(", ") +
        "."
      : "",
    services.length > 0
      ? "Experiencia acreditada en " + services.join("; ") + "."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

// Technical drafts one section, unless the person or a draft already wrote it.
async function draftOneSection(act: Act, draft: Draft) {
  const section = draft.tender.technicalOffer[0];

  if (!section) return null;

  const current = draft.offer.data.technical?.[section.id];

  if (current !== undefined && findPending(current).length === 0)
    return `Técnica conservó la sección «${section.title}» que ya estaba escrita.`;

  const text = sectionText(draft.company);
  const entry = text
    ? { sectionId: section.id, text }
    : {
        sectionId: section.id,
        pending:
          "La Ficha de empresa no acredita maquinaria ni experiencia para esta sección.",
      };
  const result = await writeTechnicalOffer.run(
    { sections: [entry] },
    act("technical-analyst", "writeTechnicalOffer"),
  );
  // A technical part is a record of sections, so its refusal is told apart by shape.
  const refused = refusal.safeParse(result).data?.refused;

  if (refused) return refused;

  return text
    ? `Técnica redactó la sección «${section.title}» con la capacidad que acredita la Ficha.`
    : `Técnica dejó pendiente la sección «${section.title}»: ${entry.pending}`;
}

// A published value as written, or empty while the buyer left it pending.
const shown = (value: string | number | { pending: object }) =>
  typeof value === "object" ? "" : String(value);

// "0,02 horas de camión por m2": the yield the person estimates, in hours of
// equipment per unit of a Partida.
const yieldPattern =
  /(\d+(?:[.,]\d+)?)\s*(?:h|hrs?|horas?)\s+(?:de\s+([\p{L}\s]+?)\s+)?por\s+([\p{L}\d²³]+)/iu;

export function statedYield(text: string) {
  const match = yieldPattern.exec(text);

  if (!match) return null;

  const value = Number(match[1].replace(",", "."));

  return value > 0
    ? { value, equipment: match[2]?.trim() ?? null, unit: plain(match[3]) }
    : null;
}

type Stated = NonNullable<ReturnType<typeof statedYield>>;

const hourly = (company: CompanyProfile) =>
  (company.costs ?? []).filter(
    (cost) => cost.kind === "equipment" && plain(cost.unit) === "hora",
  );

// The Insumo the person named: the Ficha's hourly equipment that matches its
// words, or a new one that Finanzas leaves without a price.
function suppliedEquipment(stated: Stated, company: CompanyProfile) {
  const words = plain(stated.equipment ?? "")
    .split(/\s+/)
    .filter((word) => word.length > 3);
  const costs = hourly(company);
  const match =
    words.length === 0
      ? costs[0]
      : costs.find((cost) =>
          words.some((word) => plain(cost.description).includes(word)),
        );

  return {
    id: "s1",
    kind: "equipment" as const,
    description: match?.description ?? "Hora de " + stated.equipment,
    unit: "hora",
    yield: stated.value,
  };
}

// Technical defines one Partida's APU with the yield the person stated.
async function structureOne(act: Act, draft: Draft, text: string) {
  const stated = statedYield(text);

  if (!stated)
    return {
      note: "Para el APU necesito el rendimiento que estimas, por ejemplo «0,02 horas de camión por m2».",
      itemId: null,
    };

  const item = draft.tender.items.find(
    (candidate) => plain(shown(candidate.unit)) === stated.unit,
  );

  if (!item)
    return {
      note: `Ninguna Partida publicada se mide en ${stated.unit}: indica el rendimiento por la unidad de una Partida.`,
      itemId: null,
    };

  const supply = suppliedEquipment(stated, draft.company);
  const result = await writeApuStructure.run(
    { items: [{ itemId: item.id, supplies: [supply] }] },
    act("technical-analyst", "writeApuStructure"),
  );

  return {
    note: `Técnica definió el APU de «${shown(item.description)}»: ${supply.yield} ${supply.unit} de ${supply.description} por ${shown(item.unit)}, para la cantidad publicada de ${shown(item.quantity)} ${shown(item.unit)}.`,
    itemId: "refused" in result ? null : item.id,
  };
}

// Finanzas prices each Insumo with the Ficha cost of its kind and unit, or
// leaves it pending. The overhead and profit are the ones the instructions set.
async function priceOne(act: Act, draft: Draft, itemId: string) {
  const stored = await offerOfConversation(draft.conversationId);
  const structure = stored?.data.apu?.[itemId];

  if (!structure) return null;

  const prices = structure.supplies.map((supply) => {
    const cost = (draft.company.costs ?? []).find(
      (entry) =>
        entry.kind === supply.kind &&
        plain(entry.unit) === plain(supply.unit) &&
        entry.description === supply.description,
    );

    return {
      supplyId: supply.id,
      price: cost
        ? { from: "ficha" as const, costId: cost.id }
        : {
            from: "pending" as const,
            reason: `La Ficha de empresa no tiene una tarifa para ${supply.description}.`,
          },
    };
  });

  await priceSupplies.run(
    { items: [{ itemId, prices, overheadPct: 15, profitPct: 10 }] },
    act("financial-analyst", "priceSupplies"),
  );

  return pricingNote(draft, itemId);
}

async function pricingNote(draft: Draft, itemId: string) {
  const stored = await offerOfConversation(draft.conversationId);
  const lines = economicLines(draft.tender, stored?.data);
  const line = lines.find((candidate) => candidate.id === itemId);
  const total = economicTotal(lines);

  if (!line || line.apuPrice === null)
    return "Finanzas dejó el precio pendiente: falta una tarifa en la Ficha de empresa.";

  return [
    `Finanzas propone ${clp(line.apuPrice)} por ${shown(line.unit)}, con 15 % de gastos generales y 10 % de utilidad sobre el costo directo` +
      (line.total === null ? "." : `: ${clp(line.total)} en la Partida.`),
    "El precio queda por confirmar.",
    ...(total === null
      ? ["Faltan precios de otras Partidas para el total."]
      : calibration(total, draft.tender.budget.available)),
  ].join(" ");
}

// Legal and Technical work at once; Finanzas prices what Technical defined.
async function prepare(act: Act, draft: Draft, text: string) {
  const [annex, section, structure] = await Promise.all([
    fillOneAnnex(act, draft),
    draftOneSection(act, draft),
    structureOne(act, draft, text),
  ]);
  const price = structure.itemId
    ? await priceOne(act, draft, structure.itemId)
    : null;

  return reply(
    "Preparé un borrador básico de la Oferta:",
    annex,
    ...(section ? [section] : []),
    structure.note,
    ...(price ? [price] : []),
    "Revisa, corrige y resuelve los pendientes en la pestaña «Oferta». Ahí confirmas el precio cuando corresponda.",
  );
}

function tableFills(annex: Annex): AnnexFill[] {
  return annex.fields.flatMap((field): AnnexFill[] => {
    if (field.type !== "table") return [];
    const target = {
      annexId: annex.id,
      fieldId: field.id,
      from: "ficha-rows" as const,
    };
    switch (field.id) {
      case "maquinaria":
        return [
          {
            ...target,
            list: "machinery",
            columns: {
              equipo: "equipment",
              cantidad: "quantity",
              propia: "owned",
            },
          },
        ];
      case "obras":
        return [
          {
            ...target,
            list: "experience",
            columns: {
              mandante: "client",
              obra: "service",
              termino: "finishedOn",
            },
          },
        ];
      case "servicios-similares":
        return [
          {
            ...target,
            list: "experience",
            columns: {
              mandante: "client",
              servicio: "service",
              termino: "finishedOn",
            },
          },
        ];
      default:
        return [];
    }
  });
}

async function prepareAll(act: Act, draft: Draft, text: string) {
  const rates = new Map<string, Stated>();
  for (const phrase of text.split(";")) {
    const rate = statedYield(phrase);
    if (rate) rates.set(rate.unit, rate);
  }
  const items = draft.tender.items.flatMap((item) => {
    const rate = rates.get(plain(shown(item.unit)));
    return rate
      ? [
          {
            itemId: item.id,
            supplies: [suppliedEquipment(rate, draft.company)],
          },
        ]
      : [];
  });
  if (!items.length)
    return reply(
      "Indica un rendimiento por unidad, separado por punto y coma.",
    );
  await fillOneAnnex(act, draft);
  const tables = await fillAnnexes.run(
    { fills: draft.tender.annexes.flatMap(tableFills) },
    act("legal-analyst", "fillAnnexes"),
  );
  if ("refused" in tables) return reply(tables.refused);
  await recordDoubts.run(
    { doubts: [], preserve: true },
    act("legal-analyst", "recordDoubts"),
  );
  await draftOneSection(act, draft);
  const structure = await writeApuStructure.run(
    { items },
    act("technical-analyst", "writeApuStructure"),
  );
  if ("refused" in structure) return reply(structure.refused);
  for (const item of items) await priceOne(act, draft, item.itemId);
  return reply(
    "Revisa las tablas de la Ficha y los precios en «Oferta». Completa los Anexos y las secciones técnicas pendientes. Confirma los precios antes de pedir las revisiones.",
  );
}
async function workOnOffer(act: Act, draft: Draft, text: string) {
  if (/^revisa (?:la )?oferta/i.test(text)) {
    const data = draft.offer.data;
    const stages = preparation(data, submitIssues(data, draft.tender));
    if (!stages.every((stage) => stage.ready))
      return reply(
        "Completa las tres Etapas antes de revisar: " +
          stages.map((s) => s.name + " · " + s.state).join(", "),
      );
    return reply(await demoReviews(act));
  }
  if (/prepara todas las partidas/i.test(text))
    return prepareAll(act, draft, text);
  return preparing.test(text)
    ? prepare(act, draft, text)
    : evaluate(act, draft);
}
const preparing = /prepar|borrador/iu;

export const bobDemo: DemoTurn = async (input, signal, emit) => {
  const offer = await offerOfConversation(input.conversationId);

  if (!offer && standaloneDocument(input)) return;
  if (!offer)
    return reply(
      "Elige una licitación en «Licitaciones publicadas» para que la evalúe. Sin tu elección no evalúo ninguna.",
    );

  const act: Act = (subagent, step) => {
    emit({ type: "activity", label: subagent + " · " + step });

    const caller: Caller = { agent: "bob", subagent };

    return {
      signal,
      caller,
      runId: input.runId,
      conversation: { id: input.conversationId, ownerId: input.ownerId },
      files: input.files,
      paid: noPaidCalls,
    };
  };
  const { tender } = await readPublishedTender(offer.tenderId);
  const draft = {
    conversationId: input.conversationId,
    offer,
    tender,
    company: await readCompany(offer.ownerId),
  };

  return workOnOffer(act, draft, input.text);
};
