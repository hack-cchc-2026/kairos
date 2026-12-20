// K12: support for drafting the administrative Bases from the Licitación
// anterior. The guide is the case's review aid: the person responsible
// validates its validity, applicability and source before any numeral is
// treated as mandatory. Nothing here blocks publication by reading prose
// (ADR 0029).

import { isPending } from "./costing";
import type { TenderDocument } from "./schema";

export type GuideItem = {
  numeral: number;
  subject: string;
  // Section and pages of the previous tender's Bases in the demo case.
  previous: { section: string; pages: string };
};

export const basesGuide: readonly GuideItem[] = [
  {
    numeral: 1,
    subject: "Admisibilidad",
    previous: { section: "A.3 y A.4", pages: "pp. 13–19" },
  },
  {
    numeral: 2,
    subject: "Especificaciones técnicas",
    previous: { section: "B.1 y B.2", pages: "p. 38" },
  },
  {
    numeral: 3,
    subject: "Presupuesto disponible",
    previous: { section: "A.1.2", pages: "p. 5" },
  },
  {
    numeral: 4,
    subject: "Calendario y vigencia",
    previous: { section: "A.1.3 y A.6.4", pages: "pp. 5–7 y 24" },
  },
  {
    numeral: 5,
    subject: "Recepción conforme y pago",
    previous: { section: "A.14", pages: "pp. 31–33" },
  },
  {
    numeral: 6,
    subject: "Plazo de prestación",
    previous: { section: "A.6.4.2", pages: "p. 24" },
  },
  {
    numeral: 7,
    subject: "Garantías exigidas",
    previous: { section: "A.2", pages: "pp. 8–12" },
  },
  {
    numeral: 8,
    subject: "Evaluación y adjudicación",
    previous: { section: "A.4.7 y Anexo 4", pages: "pp. 20 y 55–57" },
  },
  {
    numeral: 9,
    subject: "Formalización del contrato",
    previous: { section: "A.6.1", pages: "p. 23" },
  },
  {
    numeral: 10,
    subject: "Deudas laborales y previsionales",
    previous: { section: "A.5.2 y A.5.3", pages: "p. 22" },
  },
  {
    numeral: 11,
    subject: "Comisión evaluadora",
    previous: { section: "A.4.5", pages: "p. 19" },
  },
  {
    numeral: 12,
    subject: "Incumplimientos y sanciones",
    previous: { section: "A.19 y procedimiento", pages: "pp. 35–37" },
  },
];

export type GuideDecision =
  | {
      numeral: number;
      kind: "section";
      clauseId: string;
      title: string;
      // null while a Pendiente stands in place of the text.
      text: string | null;
    }
  | { numeral: number; kind: "not-applicable"; reason: string };

// In order of preference when several decisions fall on one numeral.
const guideStates = [
  "covered",
  "not-applicable",
  "pending",
  "title-only",
  "gap",
] as const;

export type GuideState = (typeof guideStates)[number];

function stateOf(decision: GuideDecision): GuideState {
  if (decision.kind === "not-applicable")
    return decision.reason.trim() ? "not-applicable" : "gap";
  if (decision.text === null) return "pending";
  return decision.text.trim() ? "covered" : "title-only";
}

// One row per numeral. A section with only a title is incomplete, and an
// unjustified inapplicability is a gap.
export function reviewGuide(decisions: readonly GuideDecision[]) {
  return basesGuide.map((item) => {
    const states = new Set(
      decisions.flatMap((d) =>
        d.numeral === item.numeral ? [stateOf(d)] : [],
      ),
    );
    const state = guideStates.find((s) => states.has(s)) ?? "gap";
    return { ...item, state };
  });
}

// Title words that place a clause under a numeral. Reading a title only
// orients the review; it never blocks publication.
const titleWords: readonly [number, RegExp][] = [
  [1, /admisib|identificación del oferente|declaraciones juradas/i],
  [2, /especificaci|alcance del servicio|metodolog/i],
  [3, /presupuesto/i],
  [4, /calendario|cronograma|plazo de inicio|vigencia/i],
  [5, /pago|recepción conforme/i],
  [6, /plazo de (prestación|ejecución)|duración/i],
  [7, /garant/i],
  [8, /evaluaci|adjudicaci|desempate/i],
  [9, /formalizaci|firma del contrato|orden de compra/i],
  [10, /laboral|previsional|remuneraci/i],
  [11, /comisión/i],
  [12, /multa|sanci|incumplim/i],
];

export type DraftClause = Pick<
  NonNullable<TenderDocument["bases"]>["administrative"][number],
  "id" | "title" | "text"
>;

// The guide of a draft and the queries its omissions open with the demo's
// single contact: one per pending or empty section title.
export function draftGuide(clauses: readonly DraftClause[]) {
  const decisions = clauses.flatMap((clause) =>
    titleWords.flatMap(([numeral, words]): GuideDecision[] =>
      words.test(clause.title)
        ? [
            {
              numeral,
              kind: "section",
              clauseId: clause.id,
              title: clause.title,
              text: isPending(clause.text) ? null : clause.text,
            },
          ]
        : [],
    ),
  );
  const omissions = clauses.flatMap((clause) =>
    isPending(clause.text) || !clause.text.trim() ? [clause.title] : [],
  );
  return { rows: reviewGuide(decisions), queries: askContact([], omissions) };
}

export type BaseTipo = {
  id: string;
  services: readonly string[];
  pdf: Uint8Array;
};

// An applicable Base Tipo keeps its PDF unchanged; only its Anexos are edited.
export function basesStart(service: string, catalog: readonly BaseTipo[]) {
  const match = catalog.find((base) => base.services.includes(service));
  return match
    ? {
        kind: "base-tipo" as const,
        baseTipo: match.id,
        pdf: match.pdf,
        editable: "annexes" as const,
      }
    : { kind: "draft" as const };
}

export type ContactQuery =
  | { subject: string; state: "open" }
  | { subject: string; state: "answered"; answer: string };

// The demo routes every query through the person in charge of the tender.
// An omission found again asks nothing new.
export function askContact(
  queries: readonly ContactQuery[],
  omissions: readonly string[],
): ContactQuery[] {
  const asked = new Set(queries.map((q) => q.subject));
  const added = [...new Set(omissions)].flatMap((subject): ContactQuery[] =>
    asked.has(subject) ? [] : [{ subject, state: "open" }],
  );
  return [...queries, ...added];
}

export function answerContact(
  queries: readonly ContactQuery[],
  subject: string,
  answer: string,
): ContactQuery[] {
  return queries.map((q) =>
    q.subject === subject ? { subject, state: "answered", answer } : q,
  );
}

// Open points hold publication; drafting continues meanwhile.
export const openHolds = (queries: readonly ContactQuery[]) =>
  queries.flatMap((q) => (q.state === "open" ? [q.subject] : []));
