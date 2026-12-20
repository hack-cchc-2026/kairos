import { assert, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { pendingFor, type TenderDocument } from "../src/tenders/schema";
import {
  missingSections,
  previousSections,
  previousWeights,
  rubricCriteria,
} from "../src/tenders/prepare-bases";

const cite = (page: number, quote: string) => ({
  attachmentId: "bases-2025",
  page,
  quote,
});

const data = {
  items: demoTender.items,
  requirement: demoTender.requirement,
  previousTender: {
    ...demoTender.previousTender,
    bases: {
      technical: [
        { title: "Alcance del servicio", text: "Toda la quebrada" },
        { title: "Disposición final de residuos", text: "Relleno autorizado" },
      ],
      administrative: [
        { title: "Condiciones de pago", text: "Pago mensual por estado" },
        {
          title: "Multas",
          text: pendingFor("legal", "La sección solo tiene título."),
        },
      ],
    },
  },
  sources: {
    "previousTender.bases.technical.0.text": cite(9, "Toda la quebrada"),
    "previousTender.bases.administrative.0.text": cite(
      12,
      "Pago mensual por estado",
    ),
  },
} satisfies Partial<TenderDocument>;

it("carries each previous clause with its subject and the page that states it", () => {
  const { clauses, incomplete } = previousSections(data);

  expect(clauses).toEqual([
    {
      id: "previa-t1",
      subject: "scope",
      title: "Alcance del servicio",
      text: "Toda la quebrada",
      citation: cite(9, "Toda la quebrada"),
    },
    {
      id: "previa-a1",
      subject: "payment",
      title: "Condiciones de pago",
      text: "Pago mensual por estado",
      citation: cite(12, "Pago mensual por estado"),
    },
  ]);
  expect(incomplete).toEqual([
    {
      title: "Disposición final de residuos",
      reason: "sin fuente verificada",
    },
    { title: "Multas", reason: "solo tiene título" },
  ]);
});

it("drafts the Bases from the previous clauses instead of an empty antecedent", () => {
  const writes = missingSections(data);
  const bases = writes?.find((write) => write.part === "bases")?.value;

  expect(bases).toBeDefined();
  const carried = [
    ...(bases?.technical ?? []),
    ...(bases?.administrative ?? []),
  ].filter((clause) => clause.origin.kind === "previous-tender");
  expect(carried.map((clause) => clause.title)).toContain(
    "Condiciones de pago",
  );
  expect(
    carried.find((clause) => clause.title === "Condiciones de pago")?.origin,
  ).toMatchObject({ citation: { page: 12 } });
});

it.each(["technical", "administrative"] as const)(
  "fills only the empty %s Bases and preserves the other clauses on retry",
  (missing) => {
    const saved = { ...demoTender.bases, [missing]: [] };
    const kept = missing === "technical" ? "administrative" : "technical";
    const completed = missingSections({ ...data, bases: saved })?.find(
      (write) => write.part === "bases",
    )?.value;
    assert.isDefined(completed);
    expect(completed[missing].length).toBeGreaterThan(0);
    expect(completed[kept]).toStrictEqual(demoTender.bases[kept]);
    const retry = missingSections({ ...demoTender, bases: completed });
    expect(retry).toEqual([]);
  },
);

it("drafts both empty lists without replacing saved Anexos", () => {
  const writes = missingSections({
    ...data,
    bases: { technical: [], administrative: [] },
    annexes: demoTender.annexes,
  });
  assert.isDefined(writes);
  const bases = writes.find((write) => write.part === "bases")?.value;
  assert.isDefined(bases);
  expect(bases.technical.length).toBeGreaterThan(0);
  expect(bases.administrative.length).toBeGreaterThan(0);
  expect(writes.map((write) => write.part)).not.toContain("annexes");
});

it("requires the Partidas before completing partial Bases", () => {
  expect(
    missingSections({
      requirement: data.requirement,
      bases: { technical: [], administrative: demoTender.bases.administrative },
    }),
  ).toBeUndefined();
});

it("proposes the previous tender's weights only when every Criterio maps and they sum 100", () => {
  const criteria = [
    { name: "Oferta económica", weight: 60 },
    { name: "Experiencia", weight: 25 },
    { name: "Propuesta técnica", weight: 15 },
  ];
  const withCriteria = (list: typeof criteria) => ({
    previousTender: { ...data.previousTender, criteria: list },
  });

  expect(previousWeights(withCriteria(criteria))).toEqual({
    economic: 60,
    experience: 25,
    technical: 15,
  });
  expect(
    previousWeights(
      withCriteria([
        criteria[0],
        { name: "Experiencia", weight: 20 },
        criteria[2],
      ]),
    ),
  ).toBeUndefined();
  expect(
    previousWeights(
      withCriteria([
        criteria[0],
        { name: "Plazo de entrega", weight: 25 },
        criteria[2],
      ]),
    ),
  ).toBeUndefined();
  expect(
    missingSections({ ...data, ...withCriteria(criteria) })?.find(
      (write) => write.part === "criteria",
    )?.value,
  ).toMatchObject({
    items: [
      { id: "c-economic", weight: 60 },
      { id: "c-experience", weight: 25 },
      { id: "c-technical", weight: 15 },
    ],
  });
});

it("writes the buyer's rubric into the technical Criterio and keeps the other Criterios", () => {
  const drafted = {
    ...data,
    previousTender: {
      ...data.previousTender,
      criteria: [
        { name: "Oferta económica", weight: 60 },
        { name: "Experiencia", weight: 25 },
        { name: "Propuesta técnica", weight: 15 },
      ],
    },
  };
  const criteria = missingSections(drafted)?.find(
    (write) => write.part === "criteria",
  )?.value;
  if (!criteria || !("items" in criteria)) throw new Error("Missing criteria");
  const rubric = [
    {
      factor: "Metodología",
      points: 60,
      evidence: "la secuencia de faenas por quebrada",
      source: { kind: "technical-section" as const, id: "metodologia" },
      award: { kind: "binary" as const },
    },
    {
      factor: "Seguridad",
      points: 40,
      evidence: "las medidas por faena",
      source: { kind: "technical-section" as const, id: "seguridad" },
      award: { kind: "binary" as const },
    },
  ];

  const revised = rubricCriteria({ ...drafted, criteria }, rubric);

  expect(revised.items.slice(0, 2)).toEqual(criteria.items.slice(0, 2));
  expect(revised.items[2]).toMatchObject({ id: "c-technical", weight: 15 });
  expect(typeof revised.items[2].formula).toBe("string");
  expect(String(revised.items[2].formula)).toContain("Metodología: 60 puntos");
  expect(revised.tieBreak).toEqual(criteria.tieBreak);
  const incomplete = rubricCriteria({ ...drafted, criteria }, [
    { ...rubric[0], source: undefined },
  ]);
  expect(incomplete.items[2].formula).toHaveProperty(
    "pending.role",
    "procurement",
  );
});

it.each(["scope", "objective", "exclusions"] as const)(
  "keeps the %s decision open and drafts independent clauses and annexes",
  (field) => {
    const decision = pendingFor("requester", "Falta precisar el alcance.");
    const requirement = { ...data.requirement, [field]: decision };
    const writes = missingSections({ ...data, requirement });
    assert.isDefined(writes);
    const bases = writes.find((write) => write.part === "bases")?.value;
    assert.isDefined(bases);
    expect(bases.technical.map(({ text }) => text)).toContainEqual(decision);
    expect(JSON.stringify(bases)).not.toContain("[object Object]");
    expect(JSON.stringify(bases)).toContain(
      field === "objective"
        ? data.requirement.scope
        : data.requirement.objective,
    );
    expect(bases.administrative.length).toBeGreaterThan(0);
    expect(
      writes.find((write) => write.part === "annexes")?.value.length,
    ).toBeGreaterThan(0);
    expect(
      writes.some(({ part }) => part === "requirement" || part === "budget"),
    ).toBe(false);
  },
);
