// Demo tender: recompra of the quebradas cleaning service of Municipalidad de Las Condes.
// Public data: only `previousTender` (2345-96-LR26 and its background), read from
// the Mercado Público API on 2026-12-18.
// Synthetic data: everything else. The previous tender's attachments were not
// downloaded yet, so Partidas, quantities, APU, Requerimiento, Requisitos,
// Criterios, clauses, Anexos, schedule and budget are examples, not its real content.
import { minimumTermArticle } from "./norm";
import type { TenderDocument } from "./schema";

export const DEMO_TENDER_ID = "6f1c2a4e-8b3d-4c5f-9a7e-1d2b3c4d5e6f";

export const DEMO_PUBLISHED_AT = "2026-12-18T12:00:00-03:00";

export const DEMO_BUYER = {
  id: "demo-buyer-las-condes",
  email: "demo-buyer@example.invalid",
  name: "Comprador de ejemplo (Las Condes)",
  role: "buyer",
} as const;

const exampleSource = { kind: "user", correctedOn: "2026-12-18" } as const;

export const demoTender = {
  requirement: {
    objective:
      "Mantener limpias las quebradas de la comuna para reducir el riesgo de desbordes, aluviones e incendios.",
    scope:
      "Limpieza de cauces, retiro y disposición de residuos, roce de vegetación en taludes y limpieza de rejillas y obras de arte en las quebradas de la comuna.",
    exclusions: [
      "Obras de canalización o encauzamiento",
      "Mantención de áreas verdes urbanas",
    ],
  },
  previousTender: {
    code: "2345-96-LR26",
    publishedOn: "2026-07-23",
    awardedOn: "2026-10-23",
    estimatedAmount: 500000000,
    awardedAmount: 234892700,
    unitAmounts: 2301000,
    bidders: 10,
    forumQuestions: [],
    background: [
      { code: "2560-29-LP25", outcome: "awarded", bidders: 6 },
      { code: "2560-109-LP25", outcome: "revoked" },
    ],
  },
  general: {
    name: "Servicio de limpieza de quebradas, recompra (ejemplo)",
    description:
      "Licitación de ejemplo con datos sintéticos. Solo los datos de la licitación anterior 2345-96-LR26 son públicos; partidas, cantidades, requisitos, criterios, cláusulas, anexos, cronograma y presupuesto son de ejemplo.",
    currency: "CLP",
    openingStages: 1,
    buyer: {
      name: "Municipalidad de Las Condes",
      unit: "Dirección de Medio Ambiente (ejemplo)",
      region: "Región Metropolitana",
      contact: "compras@example.invalid",
    },
    contract: {
      durationMonths: 12,
      paymentTerms:
        "Estados de pago mensuales a 30 días contra informe de avance aprobado.",
      subcontracting: false,
    },
    categories: ["Servicios de limpieza y mantención de cauces"],
  },
  items: [
    {
      id: "p1",
      description:
        "Limpieza manual de cauces y retiro de residuos (dato de ejemplo)",
      unit: "m2",
      quantity: 85000,
    },
    {
      id: "p2",
      description:
        "Transporte de residuos a disposición final autorizada (dato de ejemplo)",
      unit: "m3",
      quantity: 3200,
    },
    {
      id: "p3",
      description: "Roce y despeje de vegetación en taludes (dato de ejemplo)",
      unit: "m2",
      quantity: 42000,
    },
    {
      id: "p4",
      description:
        "Limpieza de rejillas, sumideros y obras de arte (dato de ejemplo)",
      unit: "un",
      quantity: 120,
    },
  ],
  costing: {
    apu: {
      p1: {
        supplies: [
          {
            kind: "labor",
            description: "Cuadrilla de limpieza",
            unit: "hh",
            yield: 0.3,
            price: { amount: 6500, source: exampleSource },
          },
          {
            kind: "material",
            description: "Sacos y elementos de recolección",
            unit: "un",
            yield: 0.1,
            price: { amount: 500, source: exampleSource },
          },
        ],
        overheadPct: 15,
        profitPct: 10,
      },
      p2: {
        supplies: [
          {
            kind: "equipment",
            description: "Camión tolva 10 m3",
            unit: "h",
            yield: 0.3,
            price: { amount: 48000, source: exampleSource },
          },
        ],
        overheadPct: 15,
        profitPct: 10,
      },
      p3: {
        supplies: [
          {
            kind: "labor",
            description: "Cuadrilla de roce",
            unit: "hh",
            yield: 0.35,
            price: { amount: 6500, source: exampleSource },
          },
          {
            kind: "equipment",
            description: "Desbrozadora",
            unit: "h",
            yield: 0.15,
            price: { amount: 1900, source: exampleSource },
          },
        ],
        overheadPct: 15,
        profitPct: 10,
      },
      p4: {
        supplies: [
          {
            kind: "labor",
            description: "Cuadrilla de limpieza",
            unit: "hh",
            yield: 40,
            price: { amount: 6500, source: exampleSource },
          },
          {
            kind: "equipment",
            description: "Camión hidrojet",
            unit: "h",
            yield: 2,
            price: { amount: 55000, source: exampleSource },
          },
        ],
        overheadPct: 15,
        profitPct: 10,
      },
    },
    referenceBudget: 460000000,
  },
  procedure: {
    utm: 460000000 / 72802,
    utmValue: 72802,
    type: "LR",
    article: minimumTermArticle,
    mandatoryAnalysis: true,
  },
  schedule: {
    publication: DEMO_PUBLISHED_AT,
    questionsStart: DEMO_PUBLISHED_AT,
    questionsEnd: "2027-01-04T15:00:00-03:00",
    siteVisit: "2027-01-06T10:00:00-03:00",
    answersPublication: "2027-01-11T15:00:00-03:00",
    closing: "2027-01-20T15:00:00-03:00",
    opening: "2027-01-20T16:00:00-03:00",
    award: "2027-02-19T15:00:00-03:00",
  },
  budget: { available: 480000000 },
  requisites: [
    {
      id: "r1",
      stage: "offer",
      category: "administrative",
      description:
        "Declaración jurada para ofertar e identificación en el Anexo 1 (dato de ejemplo)",
    },
    {
      id: "r2",
      stage: "offer",
      category: "technical",
      description:
        "Al menos tres servicios de limpieza de cauces o quebradas terminados en los últimos cinco años (dato de ejemplo)",
    },
    {
      id: "r3",
      stage: "offer",
      category: "technical",
      description:
        "Disponibilidad de al menos un camión tolva y una retroexcavadora durante el contrato (dato de ejemplo)",
    },
    {
      id: "r4",
      stage: "offer",
      category: "economic",
      description:
        "Un precio unitario neto por cada Partida en la oferta económica (dato de ejemplo)",
    },
    {
      id: "r5",
      stage: "contract",
      category: "administrative",
      description:
        "Garantía de fiel cumplimiento del 5% del precio neto del contrato (dato de ejemplo)",
    },
  ],
  criteria: {
    items: [
      {
        id: "c-economic",
        name: "Oferta económica",
        weight: 60,
        formula: "(precio mínimo ofertado / precio de la oferta) × 100",
      },
      {
        id: "c-experience",
        name: "Experiencia",
        weight: 25,
        formula:
          "servicios similares acreditados / máximo acreditado entre los oferentes × 100",
      },
      {
        id: "c-technical",
        name: "Propuesta técnica",
        weight: 15,
        formula: "puntaje de la comisión evaluadora sobre 100",
      },
    ],
    tieBreak:
      "Mayor puntaje en Oferta económica; si persiste, mayor puntaje en Experiencia; si persiste, la oferta ingresada primero.",
  },
  bases: {
    technical: [
      {
        id: "t1",
        title: "Alcance del servicio",
        text: "El adjudicado limpia los cauces, taludes y obras de arte de las quebradas indicadas en el Anexo de ubicaciones, con la frecuencia que fija el programa mensual.",
        origin: { kind: "requirement" },
      },
      {
        id: "t2",
        title: "Disposición final de residuos",
        text: "Los residuos se trasladan a un sitio de disposición final autorizado y cada viaje se respalda con su comprobante.",
        origin: { kind: "previous-tender" },
      },
    ],
    administrative: [
      {
        id: "a1",
        title: "Garantía de fiel cumplimiento",
        text: "El adjudicado entrega una garantía por el 5% del precio neto del contrato, vigente hasta 60 días hábiles después de su término.",
        origin: { kind: "regulation", article: "DS 661, arts. 121 y 122" },
      },
      {
        id: "a2",
        title: "Multas",
        text: "Las multas no superan en conjunto el 30% del precio del contrato y se aplican después de oír los descargos del adjudicado.",
        origin: { kind: "regulation", article: "DS 661, arts. 136 y 137" },
      },
    ],
  },
  annexes: [
    {
      id: "anexo-1",
      title: "Identificación del oferente",
      fields: [
        {
          id: "razon-social",
          label: "Razón social",
          type: "text",
          required: true,
        },
        { id: "rut", label: "RUT", type: "text", required: true },
        {
          id: "representante",
          label: "Representante legal",
          type: "text",
          required: true,
        },
        { id: "telefono", label: "Teléfono", type: "text", required: false },
      ],
    },
    {
      id: "anexo-2",
      title: "Experiencia y maquinaria del oferente",
      fields: [
        {
          id: "obras",
          label: "Servicios similares",
          type: "table",
          required: true,
          criterionId: "c-experience",
          columns: [
            { id: "mandante", label: "Mandante", type: "text", required: true },
            { id: "obra", label: "Servicio", type: "text", required: true },
            {
              id: "termino",
              label: "Fecha de término",
              type: "date",
              required: true,
            },
          ],
        },
        {
          id: "maquinaria",
          label: "Maquinaria disponible",
          type: "table",
          required: true,
          columns: [
            { id: "equipo", label: "Equipo", type: "text", required: true },
            {
              id: "cantidad",
              label: "Cantidad",
              type: "number",
              required: true,
            },
            { id: "propia", label: "Propia", type: "boolean", required: true },
          ],
        },
      ],
    },
    {
      id: "anexo-3",
      title: "Plazo de inicio y aceptación de las bases",
      fields: [
        {
          id: "plazo-dias",
          label: "Plazo de inicio en días corridos",
          type: "number",
          required: true,
        },
        {
          id: "acepta-bases",
          label: "Acepta las bases",
          type: "boolean",
          required: true,
        },
      ],
    },
  ],
  technicalOffer: [
    {
      id: "metodologia",
      title: "Metodología de limpieza por quebrada",
      criterionId: "c-technical",
      guidance:
        "Secuencia de faenas, frecuencia por quebrada y manejo de residuos.",
    },
    {
      id: "seguridad",
      title: "Plan de seguridad y prevención de riesgos",
      criterionId: "c-technical",
    },
  ],
  approvals: [
    { role: "legal", status: "approved" },
    { role: "finance", status: "approved" },
  ],
} satisfies TenderDocument;
