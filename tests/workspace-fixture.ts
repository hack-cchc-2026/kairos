import type { Ficha, Message, Source, Thread } from "../src/shared/contracts";
import type { OfferView } from "../src/server/offer-thread";
import type { TechnicalView } from "../src/server/technical-store";
import type { WorkspaceInput } from "../src/workspace/workspace";
import { demoTender, DEMO_TENDER_ID } from "../src/tenders/demo";
import { publicTender } from "../src/tenders/rules";
import { reviewView, type Work } from "../src/tenders/repurchase";
import { offerDocument, type OfferDocument } from "../src/offers/schema";
import { submitIssues } from "../src/offers/rules";
import {
  assessArea,
  recommendationOf,
  viabilityPart,
  type Area,
} from "../src/offers/viability";
import { demoCompany } from "../src/offers/demo-company";
import { completeOffer } from "./complete-offer";

export const attachmentId = "0b7c4c1e-7f0a-4c55-9d43-3c1c5f0e8a11";

// The Licitación anterior PDF, cited by the Ficha on its second page.
export const awarded: Source = {
  attachmentId,
  page: 2,
  quote: "Monto adjudicado: $234.892.700",
  name: "Anterior.pdf",
};
export const disposal: Source = {
  attachmentId,
  page: 3,
  quote: "Los residuos se trasladan a un sitio autorizado.",
  name: "Anterior.pdf",
};

// Markers that must never cross from one side to the other.
export const buyerPrivate = {
  objective: "OBJETIVO PRIVADO DEL REQUERIMIENTO",
  previousCode: "CODIGO-ANTERIOR-PRIVADO",
  previousClause: "CLAUSULA ANTERIOR PRIVADA",
  proposal: "PROPUESTA PRIVADA DE KAI",
};
export const supplierPrivate = {
  reason: "RAZON PRIVADA DE LA VIABILIDAD",
  doubt: "DUDA PRIVADA DEL OFERENTE",
  supply: "INSUMO PRIVADO DEL APU",
};

const at = (minute: number) =>
  new Date(Date.UTC(2026, 11, 18, 12, minute)).toISOString();

export const message = (
  id: string,
  role: Message["role"],
  minute: number,
  sources: Source[] = [],
): Message => ({
  id,
  role,
  text: role === "user" ? "¿Qué dice el acta?" : "El acta indica el monto.",
  sources,
  createdAt: at(minute),
});

const work = (overrides: Partial<Work> = {}): Work => ({
  revision: 1,
  answers: {
    objective: buyerPrivate.objective,
    removal: "Excluir",
    scope: "Tramo A",
    visit: "2027-01-10",
    budget: 125000000,
  },
  asked: true,
  blocks: [],
  warnings: [],
  ...overrides,
});

export const guided = (overrides: Partial<Work> = {}) =>
  reviewView(work(overrides), "2026-12-19");

// A block whose quote leaves the payment open: the review proposes a sentence.
export const openPayment: Work["blocks"][number] = {
  source: { ...awarded, line: 0, quote: "El pago se acordará posteriormente." },
  current: "El pago se acordará posteriormente.",
  decisions: [],
};

const bases = {
  technical: [
    demoTender.bases.technical[0],
    {
      ...demoTender.bases.technical[1],
      origin: {
        kind: "previous-tender" as const,
        citation: {
          attachmentId,
          page: disposal.page,
          quote: disposal.quote,
        },
      },
    },
  ],
  administrative: demoTender.bases.administrative,
};

const edited = {
  action: "edit" as const,
  proposal: null,
  clauseId: "t1",
  revision: 2,
  previous: "Texto inicial del alcance.",
  writer: "user" as const,
  createdAt: at(5),
};
const proposed = {
  action: "propose" as const,
  proposal: buyerPrivate.proposal,
  clauseId: "t2",
  revision: 3,
  previous: demoTender.bases.technical[1].text,
  writer: "bases-writer" as const,
  createdAt: at(8),
};

export const ficha = (overrides: Partial<Ficha> = {}): Ficha => ({
  status: "draft",
  technicalConversation: "c-kai",
  data: {
    requirement: {
      ...demoTender.requirement,
      objective: buyerPrivate.objective,
    },
    previousTender: {
      ...demoTender.previousTender,
      code: buyerPrivate.previousCode,
    },
    general: demoTender.general,
    items: demoTender.items,
    budget: demoTender.budget,
  },
  sources: {
    "previousTender.awardedAmount": awarded,
  },
  pages: {
    [attachmentId + ":2"]:
      "Acta de adjudicación.\nMonto adjudicado: $234.892.700",
    [attachmentId + ":3"]: "Los residuos se trasladan a un sitio autorizado.",
  },
  confirmed: [],
  amountReview: {
    conversationId: "c-kai",
    revision: 0,
    proposals: [],
    guaranteeWarnings: [],
    version: "v-1",
    amount: 125000000,
    confirmed: false,
    blockers: ["Falta la Visación de Jurídica."],
    bases,
    annexes: demoTender.annexes,
  },
  technicalChanges: [proposed, edited],
  ...overrides,
});

export const technical = (
  overrides: Partial<TechnicalView> = {},
): TechnicalView => ({
  revision: 4,
  clauses: [
    {
      id: "t1",
      title: "Alcance del servicio",
      wording: demoTender.bases.technical[0].text,
      editable: true,
      source: null,
      pending: null,
      history: [edited],
    },
    {
      id: "t2",
      title: "Disposición final de residuos",
      wording: demoTender.bases.technical[1].text,
      editable: true,
      source: null,
      pending: buyerPrivate.proposal,
      history: [proposed],
    },
  ],
  previous: [
    {
      title: "Cláusula anterior",
      text: buyerPrivate.previousClause,
      source: null,
    },
  ],
  ...overrides,
});

export const thread = (overrides: Partial<Thread> = {}): Thread => ({
  title: "Servicio de limpieza de quebradas, recompra (ejemplo)",
  summary: "",
  messages: [
    message("m1", "user", 1),
    message("m2", "assistant", 2, [awarded]),
    message("m3", "user", 3),
    message("m4", "assistant", 4),
  ],
  artifact: null,
  files: [
    {
      name: "Anterior.pdf",
      messageId: "m1",
      conversationId: "chat",
      originalId: null,
    },
  ],
  status: "completed",
  tender: ficha(),
  ...overrides,
});

export const kai = (
  overrides: Partial<WorkspaceInput> = {},
): WorkspaceInput => ({
  agent: "KAI",
  title: "Servicio de limpieza de quebradas, recompra (ejemplo)",
  thread: thread(),
  offer: null,
  technical: technical(),
  ...overrides,
});

export const tender = publicTender(demoTender);

const assessed = {
  tender,
  company: demoCompany,
  evidence: [
    { requisiteId: "r1", facts: ["identity.legalName"] },
    {
      requisiteId: "r2",
      facts: ["experience.e1", "experience.e2", "experience.e3"],
    },
    { requisiteId: "r3", facts: ["machinery.m1", "machinery.m2"] },
  ],
  today: "2026-12-19",
};
const area = (name: Area, reason: string) =>
  viabilityPart(assessArea(assessed, name), reason);

// Every part an Oferta needs to be sent, plus Bob's private Viabilidad and Dudas.
export const sendable = (): OfferDocument => {
  const data = offerDocument.parse(
    Object.fromEntries(
      completeOffer(tender, 5000).map(({ part, value }) => [part, value]),
    ),
  );
  const apu = Object.fromEntries(
    Object.entries(data.apu ?? {}).map(([id, structure]) => [
      id,
      {
        supplies: structure.supplies.map((supply) => ({
          ...supply,
          description: supplierPrivate.supply,
        })),
      },
    ]),
  );

  return {
    ...data,
    apu,
    legalViability: area("legal", "El F30 vence antes del cierre."),
    economicViability: area("economic", supplierPrivate.reason),
    technicalViability: area(
      "technical",
      "Cubre la región y acredita experiencia.",
    ),
    doubts: [supplierPrivate.doubt],
  };
};

type Written = OfferView["history"][number];

// One stored write of a part, as the Oferta view gives it.
export const written = (
  revision: number,
  part: Written["part"],
  author: Written["author"],
  minute: number,
): Written => ({ revision, part, author, at: at(minute) });

export const offer = (
  data: OfferDocument = sendable(),
  overrides: Partial<OfferView> = {},
): OfferView => ({
  id: "o-1",
  status: "draft",
  revision: 30,
  submittedAt: null,
  tender: { id: DEMO_TENDER_ID, ...tender },
  data,
  recommendation: recommendationOf(data),
  issues: submitIssues(data, tender),
  history: [],
  ...overrides,
});

export const bob = (
  overrides: Partial<WorkspaceInput> = {},
): WorkspaceInput => ({
  agent: "Bob",
  title: demoTender.general.name,
  thread: thread({ tender: null, files: [] }),
  offer: offer(),
  technical: null,
  ...overrides,
});
