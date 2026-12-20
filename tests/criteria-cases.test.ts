import { expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { draftBases } from "../src/tenders/drafting";
import { previousWeights, rubricCriteria } from "../src/tenders/prepare-bases";
import { publishIssues } from "../src/tenders/rules";
import type { TenderDocument } from "../src/tenders/schema";

// K13 and K14 from the plan's acceptance matrix, on the demo Licitación.
const now = new Date("2026-12-18T09:00:00-03:00");
const methodology = {
  factor: "Metodología",
  points: 60,
  evidence: "la secuencia de faenas por quebrada",
  source: { kind: "technical-section" as const, id: "metodologia" },
  award: { kind: "binary" as const },
};
const safety = {
  ...methodology,
  factor: "Seguridad",
  points: 40,
  evidence: "las medidas por faena",
  source: { kind: "technical-section" as const, id: "seguridad" },
};
const draft = (weights: Record<string, number>) =>
  draftBases({
    weights,
    requirement: { ...demoTender.requirement, clauses: [] },
    items: demoTender.items,
    previous: { clauses: [], annexes: [] },
  }).parts;
const published = (parts: ReturnType<typeof draft>): TenderDocument => ({
  ...demoTender,
  criteria: parts.criteria,
  technicalOffer: parts.technicalOffer,
  annexes: parts.annexes,
});

it("K13: weights at 95 % neither close the pauta nor spread the balance", () => {
  expect(
    previousWeights({
      previousTender: {
        ...demoTender.previousTender,
        criteria: [
          { name: "Oferta económica", weight: 60 },
          { name: "Experiencia", weight: 20 },
          { name: "Propuesta técnica", weight: 15 },
        ],
      },
    }),
  ).toBeUndefined();
  const parts = draft({ economic: 60, experience: 20, technical: 15 });
  expect(parts.criteria.items).toEqual([]);
  expect(parts.criteria.tieBreak).toHaveProperty("pending.role", "procurement");
  expect(
    publishIssues(published(parts), now).map((issue) => issue.path),
  ).toContain("criteria.tieBreak");
});

it("K13: a pending technical rubric holds publication until the person defines it", () => {
  const parts = draft({ economic: 60, experience: 25, technical: 15 });
  const pending = published(parts);
  expect(publishIssues(pending, now).map((issue) => issue.path)).toContain(
    "criteria.items.2.formula",
  );
  const defined = {
    ...pending,
    criteria: rubricCriteria(pending, [methodology, safety]),
  };
  expect(publishIssues(defined, now)).toEqual([]);
});

it("K14: a removed evidence place blocks publication by its path and its restoration resolves one source", () => {
  const parts = draft({ economic: 60, experience: 25, technical: 15 });
  const pending = published(parts);
  const defined = {
    ...pending,
    criteria: rubricCriteria(pending, [methodology, safety]),
  };
  const broken = {
    ...defined,
    technicalOffer: (defined.technicalOffer ?? []).filter(
      (section) => section.id !== "metodologia",
    ),
  };

  expect(publishIssues(broken, now)).toEqual([
    {
      path: "criteria.items.2.sources.0",
      message:
        "El Criterio «Propuesta técnica» toma evidencia de la sección «metodologia» de la oferta técnica, que la Licitación no tiene.",
    },
  ]);
  const restored = { ...broken, technicalOffer: defined.technicalOffer };
  expect(publishIssues(restored, now)).toEqual([]);
  const ids = (restored.technicalOffer ?? []).map((section) => section.id);
  for (const source of restored.criteria?.items[2].sources ?? [])
    expect(
      ids.filter((id) => typeof source !== "string" && id === source.id),
    ).toHaveLength(1);
});
