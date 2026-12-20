import { z } from "zod";
import {
  draftBases,
  draftingInput,
  preparationInput,
  type DraftingInput,
  type Subject,
} from "./drafting";
import { isPending } from "./costing";
import type { TenderDocument, TenderWrite } from "./schema";
import { Rejected } from "./rules";

type Part = "technical" | "administrative";
type PreviousClause = DraftingInput["previous"]["clauses"][number];
export type Incomplete = {
  title: string;
  reason: "solo tiene título" | "sin fuente verificada";
};

// First match wins, so the narrower subjects come before the broader ones.
const subjectWords: readonly [Subject, RegExp][] = [
  ["bid-bond", /seriedad/iu],
  ["performance-bond", /fiel cumplimiento/iu],
  ["fines", /multa/iu],
  ["payment", /pago/iu],
  ["subcontracting", /subcontrat/iu],
  ["termination", /término anticipado|terminación/iu],
  ["evaluation", /evaluación|criterio/iu],
  ["budget", /presupuesto/iu],
  ["schedule", /cronograma|calendario/iu],
  ["contract-term", /plazo|vigencia del contrato|duración/iu],
  ["waste-disposal", /residuo/iu],
  ["safety", /seguridad|prevención/iu],
  ["staff", /personal|dotación/iu],
  ["equipment", /equipo|maquinaria/iu],
  ["reporting", /informe|reporte/iu],
  ["work-plan", /metodolog|plan de trabajo|programa de trabajo/iu],
  ["scope", /alcance|objeto/iu],
  ["items", /partida/iu],
];

const fallback = {
  technical: "other-technical",
  administrative: "other-administrative",
} as const satisfies Record<Part, Subject>;

function subjectOf(title: string, part: Part): Subject {
  return (
    subjectWords.find(([, words]) => words.test(title))?.[0] ?? fallback[part]
  );
}

// Turns the stored previous tender into drafting antecedents. A clause enters
// only with the page that states its text: a section with only a title or
// without a verified source is reported instead of carried.
export function previousSections(
  data: Pick<TenderDocument, "previousTender" | "sources">,
) {
  const clauses: PreviousClause[] = [];
  const incomplete: Incomplete[] = [];
  for (const part of ["technical", "administrative"] as const) {
    const stored = data.previousTender?.bases?.[part] ?? [];
    for (const [index, clause] of stored.entries()) {
      if (isPending(clause.title)) continue;
      const { title, text } = clause;
      const citation =
        data.sources?.["previousTender.bases." + part + "." + index + ".text"];
      if (isPending(text))
        incomplete.push({ title, reason: "solo tiene título" });
      else if (!citation)
        incomplete.push({ title, reason: "sin fuente verificada" });
      else
        clauses.push({
          id: "previa-" + part[0] + (index + 1),
          subject: subjectOf(title, part),
          title,
          text,
          citation,
        });
    }
  }
  return { clauses, incomplete };
}

type Weights = NonNullable<DraftingInput["weights"]>;
const criterionWords: readonly [keyof Weights, RegExp][] = [
  ["economic", /econ[oó]mic|precio/iu],
  ["experience", /experiencia/iu],
  ["technical", /t[eé]cnic|metodolog/iu],
];

// A proposal for the buyer to validate, change or remove: the previous
// Criterios count only when each one maps to a drafted Criterio and their
// weights add up to 100. Otherwise the weights stay pending for Abastecimiento.
export function previousWeights(
  data: Pick<TenderDocument, "previousTender">,
): Weights | undefined {
  const weights: Weights = {};
  let hundredths = 0;
  for (const { name, weight } of data.previousTender?.criteria ?? []) {
    if (isPending(name) || isPending(weight)) return;
    const key = criterionWords.find(([, words]) => words.test(name))?.[0];
    if (!key || weights[key] !== undefined) return;
    weights[key] = weight;
    hundredths += Math.round(weight * 100);
  }
  return hundredths === 10000 ? weights : undefined;
}

function draftFrom(
  data: TenderDocument,
  choices: Pick<DraftingInput, "weights" | "rubric">,
) {
  const parsed = preparationInput.safeParse({
    ...choices,
    items: data.items,
    requirement: { ...data.requirement, clauses: [] },
    previous: { clauses: previousSections(data).clauses, annexes: [] },
  });
  return parsed.success ? draftBases(parsed.data) : undefined;
}

type Bases = NonNullable<TenderDocument["bases"]>;

// Both lists share one write. Keep every saved clause, including Pendientes.
function missingBases(saved: Bases, drafted: Bases): TenderWrite[] {
  const { technical, administrative } = saved;
  if (technical.length && administrative.length) return [];
  return [
    {
      part: "bases",
      value: {
        technical: technical.length ? technical : drafted.technical,
        administrative: administrative.length
          ? administrative
          : drafted.administrative,
      },
    },
  ];
}

// Estimate reviews and repeat drafting must never replace a saved section.
export function missingSections(data: TenderDocument) {
  const draft = draftFrom(data, { weights: previousWeights(data) });
  if (!draft) return;
  const { parts } = draft;
  const writes: TenderWrite[] = [
    { part: "annexes", value: parts.annexes },
    { part: "criteria", value: parts.criteria },
    { part: "technicalOffer", value: parts.technicalOffer },
    { part: "requisites", value: parts.requisites },
  ];
  const saved = data.bases ?? { technical: [], administrative: [] };
  return [
    ...missingBases(saved, parts.bases),
    ...writes.filter((write) => !data[write.part]),
  ];
}

export const rubricEdit = z.strictObject({
  baseRevision: z.number().int().nonnegative(),
  rubric: draftingInput.shape.rubric.unwrap(),
});
export type RubricEdit = z.infer<typeof rubricEdit>;
type Rubric = DraftingInput["rubric"];
type Criteria = NonNullable<TenderDocument["criteria"]>;

// The buyer's rubric replaces only the technical Criterio's formula and
// sources. Its weight, the other Criterios and the tie-break stay as saved.
export function rubricCriteria(data: TenderDocument, given: Rubric): Criteria {
  const saved = data.criteria;
  if (!saved) throw new Rejected(409, "Aún no hay Criterios de evaluación.");
  const weights = Object.fromEntries(
    saved.items.map((item) => [keyOf(item.id), item.weight]),
  );
  const drafted = draftFrom(data, { weights, rubric: given })?.parts.criteria;
  const technical = drafted?.items.find((item) => item.id === "c-technical");
  if (!technical)
    throw new Rejected(
      409,
      "El borrador no tiene el Criterio Propuesta técnica.",
    );
  return {
    ...saved,
    items: saved.items.map((item) =>
      item.id === technical.id
        ? { ...item, formula: technical.formula, sources: technical.sources }
        : item,
    ),
  };
}

const keyOf = (criterionId: string) => criterionId.replace(/^c-/u, "");
