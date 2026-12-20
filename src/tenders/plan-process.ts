import { chileanHolidays } from "./holidays";
import { calendarSchedule, classifyProcedure } from "./planning";
import { PricingError } from "./reference-prices";
import type { Need } from "./history";
import type { TenderDocument, TenderStatus, TenderWrite } from "./schema";

type Draft = {
  id: string;
  status: TenderStatus;
  need: Need | null;
  data: TenderDocument;
};
type Conversation = { ownerId: string; id: string };
type Repository = {
  load: (chat: Conversation) => Promise<Draft | null>;
  save: (
    chat: Conversation,
    basis: Draft,
    writes: TenderWrite[],
    signal: AbortSignal,
  ) => Promise<void>;
};
export type PlanRequest = {
  publication: string;
  greatComplexity: boolean | "unknown";
  // The award date the person sets; without it the award stays pending for
  // Abastecimiento (ADR 0027).
  award?: string | null;
};

// The Presupuesto referencial of an editable draft, which the Tramo needs.
function budgetOf(draft: Draft | null) {
  if (draft?.status !== "draft")
    throw new PricingError("Necesitas una Licitación en borrador.");
  const referenceBudget = draft.data.costing?.referenceBudget;
  if (typeof referenceBudget !== "number")
    throw new PricingError(
      "Primero calcula el Presupuesto referencial: el Tramo depende de él.",
    );
  return { draft, referenceBudget };
}

type Schedule = ReturnType<typeof calendarSchedule>;

// The planned milestones with the award the person set, which must follow the
// opening.
function withAward(planned: Schedule, award: string | null | undefined) {
  if (!award) return planned;
  const { opening } = planned;
  if (typeof opening === "string" && Date.parse(award) <= Date.parse(opening))
    throw new PricingError(
      "La adjudicación debe quedar después de la apertura de las ofertas.",
    );
  return { ...planned, award };
}

// The Tramo and the Cronograma follow the Presupuesto referencial the Partidas
// add up to (ADR 0027). Code classifies at the UTM of the publication month and
// schedules off Chile's holidays; the budget-estimator only asks for it.
export async function planProcess(
  repository: Repository,
  chat: Conversation,
  request: PlanRequest,
  signal: AbortSignal,
) {
  const { draft, referenceBudget } = budgetOf(await repository.load(chat));
  const classification = classifyProcedure({
    referenceBudget,
    publication: new Date(request.publication),
    greatComplexity: request.greatComplexity,
  });
  const schedule = withAward(
    calendarSchedule(request.publication, classification, chileanHolidays),
    request.award,
  );
  await repository.save(
    chat,
    draft,
    [
      { part: "procedure", value: classification.procedure },
      { part: "schedule", value: schedule },
    ],
    signal,
  );
  return {
    procedure: classification.procedure,
    schedule,
    warnings: classification.warnings,
    referenceBudget,
  };
}

const ask = /^(?:re)?calcula el tramo y el cronograma\b/iu;

// The day as written, if the calendar has it.
function realDay(year: string, month: string, day: string) {
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  return (
    date.getUTCFullYear() === +year &&
    date.getUTCMonth() === +month - 1 &&
    date.getUTCDate() === +day
  );
}

// A day the person names after «publicar el» or «adjudicar el», as dd-mm-aaaa
// or aaaa-mm-dd, at the given time in Santiago. Null for a missing or
// impossible day. December to March runs at UTC-3, as the UTM table does.
function dayAfter(text: string, verb: string, time: string) {
  const match = new RegExp(
    `\\b${verb} el (?:(\\d{2})-(\\d{2})-(\\d{4})|(\\d{4})-(\\d{2})-(\\d{2}))`,
    "iu",
  ).exec(text);
  if (!match) return null;
  const [, dd, mm, yyyy, isoYear, isoMonth, isoDay] = match;
  const [year, month, day] = yyyy
    ? [yyyy, mm, dd]
    : [isoYear, isoMonth, isoDay];
  return realDay(year, month, day)
    ? `${year}-${month}-${day}T${time}-03:00`
    : null;
}

// «Calcula el tramo y el cronograma para publicar el 21-12-2026, sin gran
// complejidad, y adjudicar el 15-03-2027.» Publication stays null until the
// person names a valid day.
export function planRequest(text: string) {
  if (!ask.test(text.trim())) return undefined;
  const greatComplexity: boolean | "unknown" =
    /\bsin gran complejidad\b/iu.test(text)
      ? false
      : /\bde gran complejidad\b/iu.test(text)
        ? true
        : "unknown";
  return {
    publication: dayAfter(text, "publicar", "12:00:00"),
    greatComplexity,
    award: dayAfter(text, "adjudicar", "15:00:00"),
  };
}
