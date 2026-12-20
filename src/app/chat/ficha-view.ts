import { z } from "zod";
import { pageKey, type Ficha, type Source } from "@/shared/contracts";
import { findQuote } from "@/shared/quote";
import {
  buyerRoles,
  day,
  money,
  pendingOf,
  type TenderDocument,
  type TenderStatus,
} from "@/tenders/schema";

type BuyerRole = (typeof buyerRoles)[number];

export type Shown =
  | { kind: "value"; text: string }
  | { kind: "confirmed"; text: string }
  | { kind: "pending"; role: BuyerRole; reason: string };
export type Row = {
  label: string;
  paths: string[];
  shown: Shown;
  sources: Source[];
};
export type Section = { title: string; rows: Row[] };

export const roleLabels: Record<BuyerRole, string> = {
  procurement: "Abastecimiento",
  requester: "Requirente",
  legal: "Jurídica",
  finance: "Finanzas",
  "internal-control": "Control interno",
  authority: "Autoridad",
};

export type Phase = "final-review";

// The three states the buyer sees (ADR 0079). The stored status stays draft or
// published (ADR 0034); the review view tells final review from preparation.
export function statusLabel(status: TenderStatus, phase?: Phase) {
  if (status === "published") return "Publicada";
  return phase === "final-review" ? "En revisión final" : "En preparación";
}

const outcomes = {
  awarded: "adjudicada",
  revoked: "revocada",
  deserted: "desierta",
} as const;

const pending = pendingOf(z.enum(buyerRoles)).transform(
  ({ pending }): Shown => ({ kind: "pending", ...pending }),
);

const slot = <T extends z.ZodType>(
  value: T,
  show: (value: z.output<T>) => string,
) =>
  z.union([
    pending,
    value.transform((parsed): Shown => ({ kind: "value", text: show(parsed) })),
  ]);

const number = (value: number) => value.toLocaleString("es-CL");
const pesos = (value: number) => "$" + number(value);
const date = (value: string) => value.split("-").reverse().join("-");
const months = (value: number) => value + (value === 1 ? " mes" : " meses");
const yesNo = (value: boolean) => (value ? "Sí" : "No");

const shownMoney = slot(money, pesos);
const shownDay = slot(day, date);
const shownMonths = slot(z.number(), months);
const shownQuantity = slot(z.number(), number);
const shownText = slot(z.string(), (text) => text);
const shownWeight = slot(z.number(), (weight) => number(weight) + "%");
const shownList = z.union([pending, z.array(z.string())]);

const value = (text: string): Shown => ({ kind: "value", text });

type Entry = { label: string; paths: string[]; shown: Shown };

const entry = (label: string, path: string, shown: Shown): Entry => ({
  label,
  paths: [path],
  shown,
});

const listed = (label: string, path: string, values: string[]) =>
  values.map((text, index) =>
    entry(label + " " + (index + 1), path + "." + index, value(text)),
  );

function list(
  label: string,
  plural: string,
  path: string,
  values: z.input<typeof shownList>,
) {
  const shown = shownList.parse(values);

  return Array.isArray(shown)
    ? listed(label, path, shown)
    : [entry(plural, path, shown)];
}

type Data = Ficha["data"];

function general(part: NonNullable<Data["general"]>): Entry[] {
  return [
    entry("Nombre", "general.name", shownText.parse(part.name)),
    entry("Descripción", "general.description", value(part.description)),
    entry("Moneda", "general.currency", value(part.currency)),
    entry(
      "Etapas de apertura",
      "general.openingStages",
      value(number(part.openingStages)),
    ),
    entry("Organismo comprador", "general.buyer.name", value(part.buyer.name)),
    entry("Unidad requirente", "general.buyer.unit", value(part.buyer.unit)),
    entry("Región", "general.buyer.region", value(part.buyer.region)),
    entry("Contacto", "general.buyer.contact", value(part.buyer.contact)),
    entry(
      "Duración del contrato",
      "general.contract.durationMonths",
      shownMonths.parse(part.contract.durationMonths),
    ),
    entry(
      "Forma de pago",
      "general.contract.paymentTerms",
      value(part.contract.paymentTerms),
    ),
    entry(
      "Subcontratación",
      "general.contract.subcontracting",
      value(yesNo(part.contract.subcontracting)),
    ),
    ...listed("Rubro", "general.categories", part.categories),
  ];
}

type Item = NonNullable<TenderDocument["items"]>[number];

function item(part: Item, index: number): Entry[] {
  const path = "items." + index;

  return [
    entry(
      "Descripción",
      path + ".description",
      shownText.parse(part.description),
    ),
    entry("Unidad", path + ".unit", shownText.parse(part.unit)),
    entry("Cantidad", path + ".quantity", shownQuantity.parse(part.quantity)),
    ...(part.specifications
      ? [
          entry(
            "Especificaciones",
            path + ".specifications",
            value(part.specifications),
          ),
        ]
      : []),
  ];
}

type Previous = NonNullable<Data["previousTender"]>;

const scheduleLabels = [
  ["questionsEnd", "Fin de preguntas"],
  ["answersPublication", "Publicación de respuestas"],
  ["closing", "Cierre de ofertas"],
  ["opening", "Apertura de ofertas"],
  ["award", "Adjudicación programada"],
] as const;

function clauses(
  kind: string,
  key: "technical" | "administrative",
  list: NonNullable<Previous["bases"]>[typeof key],
): Entry[] {
  const path = "previousTender.bases." + key + ".";

  return (list ?? []).flatMap((clause, index) => [
    entry(
      "Cláusula " + kind + " " + (index + 1),
      path + index + ".title",
      shownText.parse(clause.title),
    ),
    entry(
      "Texto de la cláusula " + kind + " " + (index + 1),
      path + index + ".text",
      shownText.parse(clause.text),
    ),
  ]);
}

type Background = Previous["background"][number];

function background(part: Background, index: number): Entry {
  const path = "previousTender.background." + index;
  const bidders =
    part.bidders === undefined ? [] : [number(part.bidders) + " oferentes"];

  return {
    label: "Antecedente " + (index + 1),
    paths: [
      path + ".code",
      path + ".outcome",
      ...(part.bidders === undefined ? [] : [path + ".bidders"]),
    ],
    shown: value([part.code, outcomes[part.outcome], ...bidders].join(" · ")),
  };
}

function previousTender(part: Previous): Entry[] {
  return [
    entry("Código", "previousTender.code", value(part.code)),
    entry(
      "Publicación",
      "previousTender.publishedOn",
      shownDay.parse(part.publishedOn),
    ),
    entry(
      "Adjudicación",
      "previousTender.awardedOn",
      shownDay.parse(part.awardedOn),
    ),
    entry(
      "Monto estimado",
      "previousTender.estimatedAmount",
      shownMoney.parse(part.estimatedAmount),
    ),
    entry(
      "Monto adjudicado",
      "previousTender.awardedAmount",
      shownMoney.parse(part.awardedAmount),
    ),
    entry(
      "Montos unitarios adjudicados",
      "previousTender.unitAmounts",
      shownMoney.parse(part.unitAmounts),
    ),
    entry(
      "Oferentes",
      "previousTender.bidders",
      shownQuantity.parse(part.bidders),
    ),
    ...listed(
      "Pregunta del foro",
      "previousTender.forumQuestions",
      part.forumQuestions,
    ),
    ...part.background.map(background),
    ...(part.criteria ?? []).flatMap((criterion, index) => [
      entry(
        "Criterio " + (index + 1),
        "previousTender.criteria." + index + ".name",
        shownText.parse(criterion.name),
      ),
      entry(
        "Ponderación del criterio " + (index + 1),
        "previousTender.criteria." + index + ".weight",
        shownWeight.parse(criterion.weight),
      ),
    ]),
    ...scheduleLabels.flatMap(([key, label]) => {
      const date = part.schedule?.[key];

      return date
        ? [entry(label, "previousTender.schedule." + key, shownDay.parse(date))]
        : [];
    }),
    ...(part.annexes ?? []).map((annex, index) =>
      entry(
        "Anexo " + (index + 1),
        "previousTender.annexes." + index + ".title",
        value(annex.title),
      ),
    ),
    ...clauses("técnica", "technical", part.bases?.technical),
    ...clauses("administrativa", "administrative", part.bases?.administrative),
  ];
}

function requirement(part: NonNullable<Data["requirement"]>): Entry[] {
  return [
    entry("Objetivo", "requirement.objective", shownText.parse(part.objective)),
    entry("Alcance", "requirement.scope", shownText.parse(part.scope)),
    ...list(
      "Exclusión",
      "Exclusiones",
      "requirement.exclusions",
      part.exclusions,
    ),
  ];
}

function cited(
  entries: Entry[],
  sources: Ficha["sources"],
  confirmed: ReadonlySet<string>,
): Row[] {
  return entries.map((entry) => {
    const pages = new Map<string, Source>();

    for (const path of entry.paths) {
      const source = sources[path];

      if (source && !pages.has(pageKey(source)))
        pages.set(pageKey(source), source);
    }

    const shown: Shown =
      entry.shown.kind === "value" &&
      entry.paths.some((path) => confirmed.has(path))
        ? { kind: "confirmed", text: entry.shown.text }
        : entry.shown;

    return { ...entry, shown, sources: [...pages.values()] };
  });
}

export function fichaSections({ data, sources, confirmed }: Ficha): Section[] {
  const section = (title: string, entries: Entry[]): Section => ({
    title,
    rows: cited(entries, sources, new Set(confirmed)),
  });
  const items = data.items?.length
    ? data.items.map((part, index) =>
        section("Partida " + (index + 1), item(part, index)),
      )
    : [section("Partidas", [])];

  return [
    section("Datos generales", data.general ? general(data.general) : []),
    ...items,
    section(
      "Presupuesto",
      data.budget
        ? [
            entry(
              "Presupuesto disponible",
              "budget.available",
              shownMoney.parse(data.budget.available),
            ),
          ]
        : [],
    ),
    section(
      "Licitación anterior",
      data.previousTender ? previousTender(data.previousTender) : [],
    ),
    section(
      "Requerimiento",
      data.requirement ? requirement(data.requirement) : [],
    ),
  ];
}

export function excerpt(text: string, quote: string) {
  const found = findQuote(text, quote);

  if (!found) return null;

  return {
    before: text.slice(0, found.start),
    quote: text.slice(found.start, found.end),
    after: text.slice(found.end),
  };
}
