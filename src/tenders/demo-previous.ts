import { demoTender } from "./demo";
import { statement } from "./demo-statements";
import type { TenderDocument } from "./schema";

export type Datum = { path: string; value: string | number | boolean };

export type Line = { text: string; datum?: Datum };

export type SyntheticDocument = { name: string; pages: Line[][] };

export const SYNTHETIC_NOTICE =
  "DOCUMENTO SINTÉTICO DE PRUEBA. No es un documento oficial de la licitación 2345-96-LR26: reemplaza sus PDF en la demo de KAI.";

const awarded = {
  code: "2560-29-LP25",
  outcome: "awarded",
  bidders: 6,
} as const;
const revoked = { code: "2560-109-LP25", outcome: "revoked" } as const;

const specifications = [
  "Se ejecuta en todas las quebradas del Anexo de ubicaciones con frecuencia mensual.",
  "Cada viaje se respalda con el comprobante del sitio de disposición final autorizado.",
  "Incluye el retiro del material cortado el mismo día de la faena.",
  "Incluye la limpieza de cámaras y el registro fotográfico antes y después.",
];

export const previous = {
  requirement: demoTender.requirement,
  previousTender: {
    ...demoTender.previousTender,
    forumQuestions: [
      "¿Se puede ofertar con maquinaria arrendada? Respuesta: sí, con contrato de arriendo vigente durante todo el servicio.",
      "¿La disposición final se paga aparte? Respuesta: no, su costo se incluye en la partida de transporte de residuos.",
    ],
    background: [awarded, revoked],
    bases: {
      technical: demoTender.bases.technical.map(({ title, text }) => ({
        title,
        text,
      })),
      administrative: demoTender.bases.administrative.map(
        ({ title, text }) => ({ title, text }),
      ),
    },
    annexes: demoTender.annexes.map(({ title }) => ({ title })),
    criteria: demoTender.criteria.items.map(({ name, weight }) => ({
      name,
      weight,
    })),
    schedule: {
      questionsEnd: "2026-08-03",
      answersPublication: "2026-08-10",
      closing: "2026-08-24",
      opening: "2026-08-24",
      award: "2026-10-23",
    },
  },
  general: {
    name: "Servicio de limpieza de quebradas de la comuna de Las Condes",
    description:
      "Limpieza periódica de cauces, taludes, rejillas y obras de arte de las quebradas de la comuna.",
    currency: "CLP",
    openingStages: 1,
    buyer: {
      name: "Municipalidad de Las Condes",
      unit: "Dirección de Medio Ambiente",
      region: "Región Metropolitana",
      contact: "compras@example.invalid",
    },
    contract: {
      durationMonths: 12,
      paymentTerms: demoTender.general.contract.paymentTerms,
      subcontracting: false,
    },
    categories: demoTender.general.categories,
  },
  items: demoTender.items.map((item, index) => ({
    id: item.id,
    description: item.description.replace(" (dato de ejemplo)", ""),
    unit: item.unit,
    quantity: item.quantity,
    specifications: specifications[index],
  })),
} satisfies Pick<
  Required<TenderDocument>,
  "requirement" | "previousTender" | "general" | "items"
>;

const { requirement, previousTender, general, items } = previous;

const note = (text: string): Line => ({ text });
const datum = (path: string, value: Datum["value"], unit?: string): Line => ({
  text: statement(path, value, unit),
  datum: { path, value },
});

const each = (path: string, values: readonly Datum["value"][]) =>
  values.map((value, index) => datum(path.replace("#", String(index)), value));

const pricedItems = items.flatMap((item, index) => [
  datum("items." + index + ".description", item.description),
  datum("items." + index + ".unit", item.unit),
  datum("items." + index + ".quantity", item.quantity, item.unit),
]);

const clauses = (kind: "technical" | "administrative") =>
  previousTender.bases[kind].flatMap((clause, index) => [
    datum(
      "previousTender.bases." + kind + "." + index + ".title",
      clause.title,
    ),
    datum("previousTender.bases." + kind + "." + index + ".text", clause.text),
  ]);

const annex = (index: number) =>
  datum(
    "previousTender.annexes." + index + ".title",
    previousTender.annexes[index].title,
  );

const criteria = previousTender.criteria.flatMap((criterion, index) => [
  datum("previousTender.criteria." + index + ".name", criterion.name),
  datum("previousTender.criteria." + index + ".weight", criterion.weight),
]);

const schedule = Object.entries(previousTender.schedule).map(([key, day]) =>
  datum("previousTender.schedule." + key, day),
);

const background = previousTender.background.flatMap((entry, index) =>
  Object.entries(entry).map(([key, value]) =>
    datum("previousTender.background." + index + "." + key, value),
  ),
);

export const previousTenderDocuments: SyntheticDocument[] = [
  {
    name: "2345-96-LR26 bases administrativas (sintético).pdf",
    pages: [
      [
        note("BASES ADMINISTRATIVAS. Licitación pública 2345-96-LR26."),
        datum("general.name", general.name),
        datum("general.buyer.name", general.buyer.name),
        datum("general.buyer.unit", general.buyer.unit),
        datum("general.buyer.region", general.buyer.region),
        datum("general.buyer.contact", general.buyer.contact),
        datum("general.currency", general.currency),
        datum("general.openingStages", general.openingStages),
        ...each("general.categories.#", general.categories),
      ],
      [
        note("CONDICIONES DEL CONTRATO."),
        datum("previousTender.estimatedAmount", previousTender.estimatedAmount),
        datum(
          "general.contract.durationMonths",
          general.contract.durationMonths,
        ),
        datum("general.contract.paymentTerms", general.contract.paymentTerms),
        datum(
          "general.contract.subcontracting",
          general.contract.subcontracting,
        ),
      ],
      [note("GARANTÍAS Y MULTAS."), ...clauses("administrative")],
      [note("CRITERIOS DE EVALUACIÓN."), ...criteria],
      [note("CRONOGRAMA."), ...schedule],
    ],
  },
  {
    name: "2345-96-LR26 bases técnicas (sintético).pdf",
    pages: [
      [
        note("BASES TÉCNICAS. Licitación pública 2345-96-LR26."),
        datum("requirement.objective", requirement.objective),
        datum("general.description", general.description),
      ],
      [
        note("ALCANCE DEL SERVICIO."),
        datum("requirement.scope", requirement.scope),
        ...each("requirement.exclusions.#", requirement.exclusions),
      ],
      [
        note("ESPECIFICACIONES POR PARTIDA."),
        ...items.map((item, index) =>
          datum("items." + index + ".specifications", item.specifications),
        ),
      ],
      [note("CLÁUSULAS TÉCNICAS."), ...clauses("technical")],
      [note("ANTECEDENTES."), ...background],
    ],
  },
  {
    name: "2345-96-LR26 anexos (sintético).pdf",
    pages: [
      [
        note("ANEXOS DE LA OFERTA."),
        annex(0),
        note("Razón social, RUT, representante legal y teléfono del oferente."),
        annex(1),
        note("Servicios similares y maquinaria disponible del oferente."),
      ],
      [annex(2), ...pricedItems],
    ],
  },
  {
    name: "2345-96-LR26 acta de adjudicación (sintético).pdf",
    pages: [
      [
        note("ACTA DE ADJUDICACIÓN."),
        datum("previousTender.code", previousTender.code),
        datum("previousTender.publishedOn", previousTender.publishedOn),
        datum("previousTender.awardedOn", previousTender.awardedOn),
        datum("previousTender.bidders", previousTender.bidders),
        datum("previousTender.awardedAmount", previousTender.awardedAmount),
        datum("previousTender.unitAmounts", previousTender.unitAmounts),
      ],
      [
        note("FORO DE PREGUNTAS Y RESPUESTAS."),
        ...each(
          "previousTender.forumQuestions.#",
          previousTender.forumQuestions,
        ),
      ],
    ],
  },
];

export const pageText = (page: Line[]) =>
  [SYNTHETIC_NOTICE, ...page.map((line) => line.text)].join("\n");

export const citedData = (attachmentIds: readonly string[]) =>
  previousTenderDocuments.flatMap((document, index) =>
    document.pages.flatMap((page, pageIndex) =>
      page.flatMap(({ text, datum }) =>
        datum
          ? [
              {
                ...datum,
                citation: {
                  attachmentId: attachmentIds[index],
                  page: pageIndex + 1,
                  quote: text,
                },
              },
            ]
          : [],
      ),
    ),
  );
