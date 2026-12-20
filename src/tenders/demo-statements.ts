import { maxQuote, type DocumentText } from "../shared/contracts";
import { findQuote } from "../shared/quote";
import { fact, maxFacts, type Fact } from "./history";
import { statedDates, statedNumbers } from "./stated";

type Value = Fact["value"];

const outcomes = {
  awarded: "adjudicada",
  revoked: "revocada",
  deserted: "desierta",
} as const;

const flags = new Map<string, boolean>([
  ["sí", true],
  ["no", false],
]);

const single = <T>(values: T[]) =>
  values.length === 1 ? values[0] : undefined;

const amount = (shown: string) => single(statedNumbers(shown));

const kinds = {
  text: {
    show: (value: Value) => "«" + value + "»",
    read: (shown: string) => /^«([^«»]+)»$/.exec(shown)?.[1],
  },
  number: {
    show: (value: Value) => Number(value).toLocaleString("es-CL"),
    read: amount,
  },
  money: {
    show: (value: Value) => "$" + Number(value).toLocaleString("es-CL"),
    read: amount,
  },
  percent: {
    show: (value: Value) => Number(value).toLocaleString("es-CL") + "%",
    read: amount,
  },
  date: {
    show: (value: Value) => String(value).split("-").reverse().join("-"),
    read: (shown: string) => single(statedDates(shown)),
  },
  outcome: {
    show: (value: Value) => outcomes[value as keyof typeof outcomes],
    read: (shown: string) =>
      Object.entries(outcomes).find(([, label]) => label === shown)?.[0],
  },
  flag: {
    show: (value: Value) => (value ? "sí" : "no"),
    read: (shown: string) => flags.get(shown),
  },
} satisfies Record<
  string,
  {
    show: (value: Value) => string;
    read: (shown: string) => Value | undefined;
  }
>;

type Field = {
  path: string;
  label: string;
  kind: keyof typeof kinds;
  unit?: string;
};

const fields: Field[] = [
  { path: "general.name", label: "Nombre de la licitación", kind: "text" },
  { path: "general.buyer.name", label: "Organismo comprador", kind: "text" },
  { path: "general.buyer.unit", label: "Unidad requirente", kind: "text" },
  { path: "general.buyer.region", label: "Región", kind: "text" },
  {
    path: "general.buyer.contact",
    label: "Contacto de Abastecimiento",
    kind: "text",
  },
  { path: "general.currency", label: "Moneda de la oferta", kind: "text" },
  {
    path: "general.openingStages",
    label: "Etapas de apertura de las ofertas",
    kind: "number",
  },
  { path: "general.categories.#", label: "Rubro #", kind: "text" },
  {
    path: "general.description",
    label: "Descripción del servicio",
    kind: "text",
  },
  {
    path: "general.contract.durationMonths",
    label: "Plazo del contrato",
    kind: "number",
    unit: "meses desde el acta de inicio",
  },
  {
    path: "general.contract.paymentTerms",
    label: "Forma de pago",
    kind: "text",
  },
  {
    path: "general.contract.subcontracting",
    label: "Subcontratación permitida",
    kind: "flag",
  },
  { path: "requirement.objective", label: "Objetivo", kind: "text" },
  { path: "requirement.scope", label: "Alcance", kind: "text" },
  { path: "requirement.exclusions.#", label: "Exclusión #", kind: "text" },
  { path: "previousTender.code", label: "Licitación pública ID", kind: "text" },
  {
    path: "previousTender.publishedOn",
    label: "Fecha de publicación",
    kind: "date",
  },
  {
    path: "previousTender.awardedOn",
    label: "Fecha de adjudicación",
    kind: "date",
  },
  {
    path: "previousTender.bidders",
    label: "Ofertas recibidas",
    kind: "number",
    unit: "oferentes",
  },
  {
    path: "previousTender.estimatedAmount",
    label: "Monto total estimado de la contratación",
    kind: "money",
    unit: "impuestos incluidos",
  },
  {
    path: "previousTender.awardedAmount",
    label: "Monto adjudicado",
    kind: "money",
    unit: "impuestos incluidos",
  },
  {
    path: "previousTender.unitAmounts",
    label: "Montos unitarios adjudicados",
    kind: "money",
  },
  {
    path: "previousTender.forumQuestions.#",
    label: "Pregunta #",
    kind: "text",
  },
  {
    path: "previousTender.background.#.code",
    label: "Licitación antecedente #",
    kind: "text",
  },
  {
    path: "previousTender.background.#.outcome",
    label: "Resultado de la licitación antecedente #",
    kind: "outcome",
  },
  {
    path: "previousTender.background.#.bidders",
    label: "Oferentes de la licitación antecedente #",
    kind: "number",
  },
  {
    path: "previousTender.bases.technical.#.title",
    label: "Cláusula técnica #, título",
    kind: "text",
  },
  {
    path: "previousTender.bases.technical.#.text",
    label: "Cláusula técnica #, texto",
    kind: "text",
  },
  {
    path: "previousTender.bases.administrative.#.title",
    label: "Cláusula administrativa #, título",
    kind: "text",
  },
  {
    path: "previousTender.bases.administrative.#.text",
    label: "Cláusula administrativa #, texto",
    kind: "text",
  },
  { path: "previousTender.annexes.#.title", label: "Anexo #", kind: "text" },
  {
    path: "previousTender.criteria.#.name",
    label: "Criterio de evaluación #",
    kind: "text",
  },
  {
    path: "previousTender.criteria.#.weight",
    label: "Ponderación del criterio #",
    kind: "percent",
  },
  {
    path: "previousTender.schedule.questionsEnd",
    label: "Fin del período de preguntas",
    kind: "date",
  },
  {
    path: "previousTender.schedule.answersPublication",
    label: "Publicación de respuestas",
    kind: "date",
  },
  {
    path: "previousTender.schedule.closing",
    label: "Cierre de recepción de ofertas",
    kind: "date",
  },
  {
    path: "previousTender.schedule.opening",
    label: "Apertura de ofertas",
    kind: "date",
  },
  {
    path: "previousTender.schedule.award",
    label: "Fecha de adjudicación programada",
    kind: "date",
  },
  { path: "items.#.description", label: "Partida p#", kind: "text" },
  { path: "items.#.unit", label: "Unidad de la Partida p#", kind: "text" },
  {
    path: "items.#.quantity",
    label: "Cantidad de la Partida p#",
    kind: "number",
  },
  {
    path: "items.#.specifications",
    label: "Especificación de la Partida p#",
    kind: "text",
  },
];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const pattern = (template: string) =>
  new RegExp("^" + escaped(template).replace("#", "(\\d+)") + "$");

const templates = fields.map((field) => ({
  field,
  path: pattern(field.path),
  label: pattern(field.label),
}));

export function statement(path: string, value: Value, unit?: string) {
  for (const { field, path: shape } of templates) {
    const match = shape.exec(path);

    if (match)
      return (
        field.label.replace("#", String(Number(match[1]) + 1)) +
        ": " +
        [kinds[field.kind].show(value), unit ?? field.unit]
          .filter(Boolean)
          .join(" ") +
        "."
      );
  }

  throw new Error("Dato sin enunciado: " + path);
}

function excerpt(said: string, page: string, value: Value) {
  if (said.length <= maxQuote) return said;

  if (!said.endsWith(": " + kinds.text.show(value) + ".")) return;
  const opening = said.indexOf("«") + 1;

  for (
    let end = said.lastIndexOf(" ", maxQuote);
    end > opening;
    end = said.lastIndexOf(" ", end - 1)
  ) {
    const quote = said.slice(0, end);

    if (findQuote(page, quote)) return quote;
  }
}

function factOf(said: string) {
  const [, label, shown] = /^(.+?): (.+)\.$/.exec(said) ?? [];

  for (const { field, label: shape } of templates) {
    const match = label === undefined ? null : shape.exec(label);

    if (!match) continue;

    const value = kinds[field.kind].read(shown);
    const index = match[1] === undefined ? "" : String(Number(match[1]) - 1);

    return value === undefined
      ? undefined
      : { path: field.path.replace("#", index), value };
  }
}

const statements = /(?:«[^«»]*»|\.(?=\S)|[^«».])+\./g;

export const readStatements = (files: DocumentText[]): Fact[] =>
  files.flatMap((file) =>
    file.pages.flatMap((text, index) =>
      Array.from(text.replace(/\s+/g, " ").matchAll(statements), ([said]) => {
        const statement = said.trim();
        const found = factOf(statement);
        const stated =
          found &&
          fact.safeParse({
            ...found,
            citation: {
              attachmentId: file.id,
              page: index + 1,
              quote: excerpt(statement, text, found.value),
            },
          });

        return stated?.success ? [stated.data] : [];
      }).flat(),
    ),
  );

// The model's facts first; each labelled statement fills a path it left out.
export function withStatements(facts: Fact[], files: DocumentText[]) {
  const sent = new Set(facts.map((f) => f.path));
  const stated = readStatements(files).filter((f) => !sent.has(f.path));
  return [...facts, ...stated].slice(0, maxFacts);
}
