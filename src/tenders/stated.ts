import { day } from "./schema";

const numbers =
  /(?:(?<![\p{L}\d])-\s?\$?\s?|\$\s?(?:-\s?)?)?(?<![\p{L}\d.,])(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?!\d|[.,]\d)/gu;

const signed = (match: string) => {
  const digits = match.replace(/[-$\s.]/g, "").replace(",", ".");

  return Number(match.includes("-") ? "-" + digits : digits);
};

export const numbersIn = (text: string) =>
  Array.from(text.matchAll(numbers), (match) => ({
    value: signed(match[0]),
    index: match.index,
    text: match[0],
  }));

export const statedNumbers = (text: string) =>
  numbersIn(text).map(({ value }) => value);

const months = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const dates =
  /(?<!\d)(?:(?<day>\d{1,2})[-/.](?<month>\d{1,2})[-/.](?<year>\d{4})|(?<isoYear>\d{4})-(?<isoMonth>\d{2})-(?<isoDay>\d{2})|(?<wordDay>\d{1,2}) de (?<wordMonth>[a-z]+) de (?<wordYear>\d{4}))(?!\d)/giu;

const twoDigits = (value: string | number) => String(value).padStart(2, "0");

const dateOf = (groups: Record<string, string | undefined>) => {
  const month =
    groups.month ??
    groups.isoMonth ??
    months.indexOf(groups.wordMonth?.toLowerCase() ?? "") + 1;

  return [
    groups.year ?? groups.isoYear ?? groups.wordYear,
    twoDigits(month),
    twoDigits(groups.day ?? groups.isoDay ?? groups.wordDay ?? ""),
  ].join("-");
};

export const datesIn = (text: string) =>
  Array.from(text.matchAll(dates), (match) => ({
    value: dateOf(match.groups ?? {}),
    index: match.index,
    text: match[0],
  })).filter(({ value }) => day.safeParse(value).success);

export const statedDates = (text: string) =>
  datesIn(text).map(({ value }) => value);
