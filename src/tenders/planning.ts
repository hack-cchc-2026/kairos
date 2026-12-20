import { z } from "zod";
import { isPending, procurement, type Pending } from "./costing";
import type { HolidayCalendar } from "./holidays";
import {
  mandatoryAnalysisAboveUtm,
  mandatoryAnalysisArticle,
  minimumTermArticle,
  procedureTiers,
} from "./norm";
import { instant, pendingFor, type TenderDocument } from "./schema";
import { monthlyUtm } from "./utm";

type Procedure = NonNullable<TenderDocument["procedure"]>;
type Schedule = NonNullable<TenderDocument["schedule"]>;

export const utmValue = z.number().int().positive().brand<"UtmValue">();

export type UtmValue = z.infer<typeof utmValue>;

export type ProcedureInput = {
  referenceBudget: number | Pending;
  publication: Date;
  greatComplexity: boolean | "unknown";
};

export type Classification = {
  procedure: Procedure;
  minDays: number | Pending;
  warnings: string[];
};

type Amount = { pesos: number; utm: number };

function amountOf(
  referenceBudget: number | Pending,
  utm: UtmValue | Pending,
): Amount | Pending {
  if (isPending(referenceBudget)) return referenceBudget;

  if (referenceBudget === 0)
    return procurement(
      "El Presupuesto referencial es cero y no fija un tramo. Revisa cantidades y precios.",
    );

  if (isPending(utm)) return utm;

  return { pesos: referenceBudget, utm };
}

const reaches = (amount: Amount, utm: number) =>
  BigInt(amount.pesos) >= BigInt(utm) * BigInt(amount.utm);

const above = (amount: Amount, utm: number) =>
  BigInt(amount.pesos) > BigInt(utm) * BigInt(amount.utm);

export function tierAt(amount: Amount) {
  const tier =
    procedureTiers.findLast((candidate) =>
      reaches(amount, candidate.fromUtm),
    ) ?? procedureTiers[0];

  return {
    utm: amount.pesos / amount.utm,
    type: tier.type,
    minDays: tier.minDays,
  };
}

const complexityPending = pendingFor(
  "legal",
  "Indica si la evaluación de las ofertas es de gran complejidad: hasta " +
    new Intl.NumberFormat("es-CL").format(mandatoryAnalysisAboveUtm) +
    " UTM, solo así el análisis técnico y económico es obligatorio (" +
    mandatoryAnalysisArticle +
    ").",
);

function analysisDuty(
  amount: Amount | Pending,
  greatComplexity: boolean | "unknown",
): boolean | Pending {
  const byAmount =
    "pending" in amount ? amount : above(amount, mandatoryAnalysisAboveUtm);

  if (byAmount === true || greatComplexity === true) return true;

  if (greatComplexity === "unknown") return complexityPending;

  return byAmount;
}

const analysisWarning =
  "El análisis técnico y económico es obligatorio (" +
  mandatoryAnalysisArticle +
  ").";

export function classifyProcedure(
  input: ProcedureInput,
  rate: UtmValue | Pending = utmAt(input.publication),
): Classification {
  const amount = amountOf(input.referenceBudget, rate);
  const mandatoryAnalysis = analysisDuty(amount, input.greatComplexity);
  const warnings = mandatoryAnalysis === true ? [analysisWarning] : [];

  if ("pending" in amount)
    return {
      procedure: { utm: amount, awardLines: 1, mandatoryAnalysis },
      minDays: amount,
      warnings,
    };

  const tier = tierAt(amount);

  return {
    procedure: {
      utm: tier.utm,
      utmValue: amount.utm,
      type: tier.type,
      article: minimumTermArticle,
      awardLines: 1,
      mandatoryAnalysis,
    },
    minDays: tier.minDays,
    warnings,
  };
}

const wholeFormat = new Intl.NumberFormat("es-CL");

export function utmLabel(referenceBudget: number, utm: UtmValue) {
  const hundredths = (BigInt(referenceBudget) * 100n) / BigInt(utm);

  if (hundredths === 0n) return "<0,01 UTM";

  return (
    wholeFormat.format(hundredths / 100n) +
    "," +
    String(hundredths % 100n).padStart(2, "0") +
    " UTM"
  );
}

const ZONE = "America/Santiago";

const DAY_MS = 86400000;

const offsetFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  timeZoneName: "longOffset",
});

const dayOf = (date: string) => Date.parse(date) / DAY_MS;

const dateOf = (day: number) =>
  new Date(day * DAY_MS).toISOString().split("T")[0];

const offsetAt = (time: number) =>
  offsetFormat
    .formatToParts(time)
    .find((entry) => entry.type === "timeZoneName")
    ?.value.slice(3) ?? "";

export function chileDay(instant: string) {
  const time = Date.parse(instant);
  const offset = offsetAt(time);
  const [hours = 0, minutes = 0, seconds = 0] = offset
    .slice(1)
    .split(":")
    .map(Number);
  const shift =
    (offset.startsWith("-") ? -1 : 1) * (hours * 3600 + minutes * 60 + seconds);

  return Math.floor((time + shift * 1000) / DAY_MS);
}

const monthName = new Intl.DateTimeFormat("es-CL", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export const chileMonth = (publication: Date) =>
  monthName.format(chileDay(publication.toISOString()) * DAY_MS);

export function utmAt(publication: Date): UtmValue | Pending {
  const day = chileDay(publication.toISOString());
  const pesos = monthlyUtm.get(dateOf(day).slice(0, 7));

  if (pesos === undefined)
    return pendingFor(
      "finance",
      "Pide a Finanzas el valor de la UTM de " +
        chileMonth(publication) +
        ", que publica el SII, para fijar el Tramo.",
    );

  return utmValue.parse(pesos);
}

const outOfRange = procurement(
  "La fecha propuesta queda fuera de las que la Licitación puede registrar. Revisa la fecha de publicación prevista.",
);

function milestone(day: number, time: string) {
  const local = dateOf(day) + "T" + time;
  const proposed = local + offsetAt(Date.parse(local + "Z"));

  return instant.safeParse(proposed).success ? proposed : outOfRange;
}

function resting(day: number, calendar: HolidayCalendar) {
  const weekday = new Date(day * DAY_MS).getUTCDay();

  return weekday === 0 || weekday === 6 || calendar.holidays.has(dateOf(day));
}

function workdayFrom(day: number, calendar: HolidayCalendar) {
  const last = dayOf(calendar.to);
  let next = day;

  while (next <= last && resting(next, calendar)) next += 1;

  return next;
}

const noCalendar = pendingFor(
  "legal",
  "Falta el calendario de feriados de Chile para fijar las fechas del plazo.",
);

const uncovered = (calendar: HolidayCalendar) =>
  pendingFor(
    "legal",
    "El calendario de feriados cubre del " +
      calendar.from +
      " al " +
      calendar.to +
      " y el plazo sale de esas fechas. Confirma los feriados para fijar el cierre.",
  );

const awardPending = procurement(
  "Fija la fecha de adjudicación según la disponibilidad de la comisión evaluadora.",
);

const termPending = (
  publication: Schedule["publication"],
  missing: Pending,
): Schedule => ({
  publication,
  questionsStart: publication,
  questionsEnd: missing,
  answersPublication: missing,
  closing: missing,
  opening: missing,
  award: awardPending,
});

export function calendarSchedule(
  publication: Schedule["publication"],
  classification: Classification,
  calendar: HolidayCalendar | undefined,
): Schedule {
  const { minDays: days } = classification;

  if (isPending(days)) return termPending(publication, days);

  if (!calendar) return termPending(publication, noCalendar);

  if (isPending(publication)) return termPending(publication, publication);

  const workday = (day: number) => workdayFrom(day, calendar);
  const answersDay = Math.floor((2 * days) / 3);
  const start = chileDay(publication);
  const questionsEnd = workday(start + Math.floor(days / 3));
  const answers = workday(Math.max(start + answersDay, questionsEnd + 1));
  const closing = workday(Math.max(start + days, answers + days - answersDay));

  if (questionsEnd < dayOf(calendar.from) || closing > dayOf(calendar.to))
    return termPending(publication, uncovered(calendar));

  return {
    publication,
    questionsStart: publication,
    questionsEnd: milestone(questionsEnd, "15:00:00"),
    answersPublication: milestone(answers, "15:00:00"),
    closing: milestone(closing, "15:00:00"),
    opening: milestone(closing, "16:00:00"),
    award: awardPending,
  };
}
