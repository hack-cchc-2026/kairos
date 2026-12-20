import { z } from "zod";
import { day, instant, money, text, type TenderDocument } from "./schema";

export type Tender = TenderDocument;
export type Finding = NonNullable<Tender["findings"]>[number];
export type Draft = Omit<Finding, "id">;
export type Warning = Draft & {
  severity: "warning";
  role: NonNullable<Draft["role"]>;
};
export type Citation = Finding["citations"][number];
export type Passage = { path: string; text: string };
type Clause = NonNullable<Tender["bases"]>["technical"][number];
type Pending = { pending: { role: string; reason: string } };

const boundary =
  /(?<=;)\s+|(?<=\.)(?<!(?:^|\P{L})(?:\p{L}|[Aa]rts?|[Ii]nc|[Nn]ro|[Nn][uú]m|[Ss]ra?|[Ss]rta|[Dd]ra?|[Ll]tda|[Aa]prox|[Pp][aá]gs?)\.)\s+(?![\p{Ll}\d])|\n+/gu;

export const clp = new Intl.NumberFormat("es-CL");

export const unconfirmed =
  "que el corpus aún no confirma; Legal debe confirmarlo";

export const given = <T>(
  schema: z.ZodType<T>,
  value: NoInfer<T> | Pending | undefined,
) => schema.safeParse(value).data;

const at = (path: string, value: string | number | undefined): Passage[] =>
  value === undefined ? [] : [{ path, text: String(value) }];

export const shownDay = (value: string) =>
  value.slice(0, 10).split("-").reverse().join("-");

const chileClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function inChile(scheduled: string) {
  const parts = chileClock.formatToParts(Date.parse(scheduled));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value;

  return {
    day: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

export const shownChileDay = (scheduled: string) =>
  shownDay(inChile(scheduled).day);

export function excerpt(text: string, match: RegExpExecArray): string {
  const start = match.index;
  const end = start + match[0].length;
  const breaks = [...text.matchAll(boundary)];
  const from = breaks.reduce(
    (cut, mark) =>
      mark.index + mark[0].length <= start ? mark.index + mark[0].length : cut,
    0,
  );
  const to = breaks.find((mark) => mark.index >= end)?.index;

  return text.slice(from, to).trim();
}

export const sentences = (passage: Passage): Passage[] =>
  passage.text.split(boundary).flatMap((text) => {
    const sentence = text.trim();

    return sentence === "" ? [] : [{ path: passage.path, text: sentence }];
  });

export const cite = (passage: Passage): Citation => ({
  path: passage.path,
  quote: passage.text,
});

export const quoteOf = (
  passage: Passage,
  match: RegExpExecArray,
): Citation => ({
  path: passage.path,
  quote: excerpt(passage.text, match),
});

const annexId = /^anexo-([1-9]\d*)$/;

const declaredNumber = (id: string) => {
  const number = Number(annexId.exec(id)?.[1]);

  return Number.isSafeInteger(number) ? number : undefined;
};

export function numberedAnnexes<T extends { id: string }>(annexes: T[]) {
  const taken = new Set(annexes.flatMap(({ id }) => declaredNumber(id) ?? []));
  const free = Array.from(
    { length: annexes.length + taken.size },
    (_, index) => index + 1,
  ).flatMap((number) => (taken.has(number) ? [] : [number]));
  const undeclared = annexes.flatMap(({ id }) =>
    declaredNumber(id) === undefined ? [id] : [],
  );

  return annexes
    .map((annex) => ({
      annex,
      number: declaredNumber(annex.id) ?? free[undeclared.indexOf(annex.id)],
    }))
    .sort((a, b) => a.number - b.number);
}

export const allClauses = (tender: Tender) =>
  (["administrative", "technical"] as const).flatMap((side) =>
    (tender.bases?.[side] ?? []).map((clause: Clause) => ({
      clause,
      path: `bases.${side}.${clause.id}`,
      words: given(text, clause.text),
    })),
  );

export const clausesOf = (tender: Tender) =>
  allClauses(tender).flatMap(({ clause, path, words }) =>
    words === undefined
      ? []
      : [{ clause, path, passage: { path: `${path}.text`, text: words } }],
  );

export function passages(tender: Tender): Passage[] {
  const { previousTender: previous, general, procedure, criteria } = tender;

  return [
    at("previousTender.code", previous?.code),
    at("previousTender.publishedOn", given(day, previous?.publishedOn)),
    at("previousTender.closedOn", given(day, previous?.closedOn)),
    at("previousTender.awardedOn", given(day, previous?.awardedOn)),
    at(
      "previousTender.estimatedAmount",
      given(money, previous?.estimatedAmount),
    ),
    at("previousTender.awardedAmount", given(money, previous?.awardedAmount)),
    at("previousTender.unitAmounts", given(money, previous?.unitAmounts)),
    at("general.name", given(text, general?.name)),
    at("general.description", general?.description),
    at(
      "general.contract.durationMonths",
      given(z.number(), general?.contract.durationMonths),
    ),
    at("general.contract.paymentTerms", general?.contract.paymentTerms),
    at("general.buyer.contact", general?.buyer.contact),
    ...(general?.categories ?? []).map((category, index) =>
      at(`general.categories.${index}`, category),
    ),
    ...(tender.items ?? []).flatMap((item) => [
      at(`items.${item.id}.description`, given(text, item.description)),
      at(`items.${item.id}.specifications`, item.specifications),
    ]),
    at("procedure.type", procedure?.type),
    at("procedure.utm", given(z.number(), procedure?.utm)),
    at("procedure.article", procedure?.article),
    ...Object.entries(tender.schedule ?? {}).map(([key, value]) =>
      at(`schedule.${key}`, given(instant, value)),
    ),
    at("budget.available", given(money, tender.budget?.available)),
    ...(tender.requisites ?? []).map((requisite) =>
      at(`requisites.${requisite.id}.description`, requisite.description),
    ),
    ...(criteria?.items ?? []).flatMap((item) => [
      at(`criteria.items.${item.id}.name`, item.name),
      at(`criteria.items.${item.id}.weight`, item.weight),
      at(`criteria.items.${item.id}.formula`, given(text, item.formula)),
      at(`criteria.items.${item.id}.description`, item.description),
    ]),
    at("criteria.tieBreak", given(z.string(), criteria?.tieBreak)),
    ...allClauses(tender).flatMap(({ clause, path, words }) => {
      const origin =
        clause.origin.kind === "regulation" ? clause.origin.article : undefined;

      return [
        at(`${path}.title`, clause.title),
        at(`${path}.text`, words),
        at(`${path}.origin.article`, origin),
      ];
    }),
    ...(tender.annexes ?? []).flatMap((annex) => [
      at(`annexes.${annex.id}.title`, annex.title),
      ...annex.fields.flatMap((field) => {
        const path = `annexes.${annex.id}.fields.${field.id}`;
        const columns = field.type === "table" ? field.columns : [];

        return [
          at(`${path}.label`, field.label),
          ...columns.map((column) =>
            at(`${path}.columns.${column.id}.label`, column.label),
          ),
        ];
      }),
    ]),
    ...(tender.technicalOffer ?? []).flatMap((section) => [
      at(`technicalOffer.${section.id}.title`, section.title),
      at(`technicalOffer.${section.id}.guidance`, section.guidance),
    ]),
  ].flat();
}

export function citedText(tender: Tender, path: string): string | undefined {
  return passages(tender).find((passage) => passage.path === path)?.text;
}

export const draftPassages = (tender: Tender) =>
  passages(tender).filter(
    (passage) => !passage.path.startsWith("previousTender."),
  );
