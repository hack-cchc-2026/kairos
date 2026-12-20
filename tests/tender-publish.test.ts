import { describe, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import {
  checkPublish,
  publicTender,
  publishIssues,
  Rejected,
} from "../src/tenders/rules";
import {
  tenderDocument,
  tenderWrite,
  type PlaceRef,
} from "../src/tenders/schema";
import { linkedOnlyTo } from "./unlinked";

const now = new Date("2026-12-18T09:00:00-03:00");

const paths = (data: Parameters<typeof publishIssues>[0]) =>
  publishIssues(data, now).map((issue) => issue.path);

const pending = {
  pending: { role: "finance", reason: "Sin cotización." },
} as const;

describe("publishing a tender", () => {
  it("accepts the demo tender with no issues", () => {
    expect(tenderDocument.safeParse(demoTender).success).toBe(true);
    expect(publishIssues(demoTender, now)).toEqual([]);
  });

  it("refuses a pending tie-break rule", () => {
    const data = {
      ...demoTender,
      criteria: { ...demoTender.criteria, tieBreak: pending },
    };

    expect(publishIssues(data, now)).toEqual([
      { path: "criteria.tieBreak", message: "Dato pendiente: finance." },
    ]);
  });

  it("leaves Criterios the bases-writer could not weigh to their Pendiente", () => {
    const data = {
      ...linkedOnlyTo(demoTender),
      criteria: {
        items: [],
        tieBreak: {
          pending: {
            role: "procurement" as const,
            reason: "Los ponderadores no suman 100. Fijarlos.",
          },
        },
      },
    };

    expect(publishIssues(data, now)).toEqual([
      { path: "criteria.tieBreak", message: "Dato pendiente: procurement." },
    ]);
  });

  it("refuses a pending Partida quantity at its path", () => {
    const [first, ...rest] = demoTender.items;
    const data = {
      ...demoTender,
      items: [{ ...first, quantity: pending }, ...rest],
    };

    expect(paths(data)).toEqual([
      "items.0.quantity",
      "costing.referenceBudget",
    ]);
  });

  it("refuses a Presupuesto referencial its Partidas and their APU no longer add up to", () => {
    const items = demoTender.items.map((item) =>
      item.id === "p4" ? { ...item, quantity: 121 } : item,
    );

    expect(publishIssues({ ...demoTender, items }, now)).toEqual([
      {
        path: "costing.referenceBudget",
        message:
          "El Presupuesto referencial no corresponde a las Partidas y sus APU, que suman CLP 460.462.500. Recalcula el costeo, el Tramo y el Cronograma.",
      },
    ]);
  });

  it("refuses a Partida without an APU as an incomplete costing", () => {
    const { p1, p2, p3 } = demoTender.costing.apu;
    const data = {
      ...demoTender,
      costing: { ...demoTender.costing, apu: { p1, p2, p3 } },
    };

    expect(publishIssues(data, now)).toEqual([
      {
        path: "costing.referenceBudget",
        message:
          "El costeo está incompleto: Faltan los totales de las Partidas p4. Recalcula el costeo, el Tramo y el Cronograma.",
      },
    ]);
  });

  it("refuses a tender without Partidas", () => {
    expect(publishIssues({ ...demoTender, items: [] }, now)).toEqual([
      { path: "items", message: "Falta al menos una Partida." },
      {
        path: "costing.referenceBudget",
        message:
          "El costeo está incompleto: La Licitación no tiene Partidas. Recalcula el costeo, el Tramo y el Cronograma.",
      },
      {
        path: "findings.minimum-content-1",
        message:
          "Hallazgo bloqueante: Las Bases no incluyen las Partidas, parte del contenido mínimo.",
      },
    ]);
  });

  it("reviews the draft again instead of trusting its stored Hallazgos", () => {
    const finding = {
      description: "El plazo contradice el cronograma.",
      citations: [],
    };
    const data = {
      ...demoTender,
      findings: [
        { ...finding, id: "f1", severity: "blocking" as const },
        { ...finding, id: "f2", severity: "warning" as const },
      ],
    };

    expect(paths(data)).toEqual([]);
  });

  it("refuses weights that do not sum 100, naming the sum", () => {
    const [economic, experience, technical] = demoTender.criteria.items;
    const data = {
      ...demoTender,
      criteria: {
        ...demoTender.criteria,
        items: [{ ...economic, weight: 50 }, experience, technical],
      },
    };
    const issues = publishIssues(data, now);

    expect(issues.map((issue) => issue.path)).toEqual([
      "findings.criteria-total-1",
    ]);
    expect(issues[0].message).toContain("90");
  });

  it("accepts weights that sum 100 up to float error", () => {
    const [economic, experience, technical] = demoTender.criteria.items;
    const data = {
      ...demoTender,
      criteria: {
        ...demoTender.criteria,
        items: [
          { ...economic, weight: 0.1 },
          { ...experience, weight: 64.1 },
          { ...technical, weight: 35.8 },
        ],
      },
    };

    expect(publishIssues(data, now)).toEqual([]);
  });

  it("refuses weights finer than a hundredth and sums off by one", () => {
    const [economic, experience, technical] = demoTender.criteria.items;
    const criteria = (weight: number) => ({
      ...demoTender.criteria,
      items: [economic, experience, { ...technical, weight }],
    });

    expect(
      tenderWrite.safeParse({ part: "criteria", value: criteria(14.996) })
        .success,
    ).toBe(false);
    expect(paths({ ...demoTender, criteria: criteria(14.99) })).toEqual([
      "findings.criteria-total-1",
    ]);
  });

  it("refuses a weight below a hundredth even when the sum is 100", () => {
    const [economic, experience] = demoTender.criteria.items;

    expect(
      tenderWrite.safeParse({
        part: "criteria",
        value: {
          ...demoTender.criteria,
          items: [
            { ...economic, weight: 100 },
            { ...experience, weight: 1e-20 },
          ],
        },
      }).success,
    ).toBe(false);
  });

  it("refuses an id that collides with an object property", () => {
    expect(
      tenderWrite.safeParse({
        part: "technicalOffer",
        value: [
          { id: "constructor", title: "Sección", criterionId: "c-technical" },
        ],
      }).success,
    ).toBe(false);
  });

  it("refuses a technical section or an Anexo field tied to a Criterio it does not publish", () => {
    const [first, ...sections] = demoTender.technicalOffer;
    const [annex, ...annexes] = demoTender.annexes;
    const [field, ...fields] = annex.fields;
    const data = {
      ...demoTender,
      technicalOffer: [{ ...first, criterionId: "c-plan" }, ...sections],
      annexes: [
        { ...annex, fields: [{ ...field, criterionId: "c-plan" }, ...fields] },
        ...annexes,
      ],
    };

    expect(publishIssues(data, now)).toEqual([
      {
        path: "annexes.0.fields.0.criterionId",
        message: "El Criterio c-plan no está publicado.",
      },
      {
        path: "technicalOffer.0.criterionId",
        message: "El Criterio c-plan no está publicado.",
      },
    ]);
  });

  it("refuses a missing tie-break rule", () => {
    const data = {
      ...demoTender,
      criteria: { items: demoTender.criteria.items },
    };

    expect(paths(data)).toEqual(["findings.tie-break-1"]);
  });

  it("refuses a missing public part", () => {
    expect(paths({ ...demoTender, annexes: undefined })).toEqual([
      "annexes",
      "findings.minimum-content-1",
    ]);
  });

  it("refuses to publish once the clock passes the closing date", () => {
    const draft = {
      status: "draft" as const,
      data: demoTender,
      confirmedAmount: demoTender.budget.available,
    };
    const afterClosing = new Date("2027-01-20T15:00:00-03:00");

    expect(() => checkPublish(draft, "kai", now)).not.toThrow();
    expect(() => checkPublish(draft, "kai", afterClosing)).toThrow(Rejected);
    expect(publishIssues(demoTender, afterClosing)).toEqual([
      {
        path: "procedure.utmValue",
        message:
          "El Tramo no usa la UTM de enero de 2027, que el SII fija en CLP 73.239. Recalcula el Tramo y el Cronograma.",
      },
      {
        path: "schedule.closing",
        message:
          "El cierre queda a 0 días de la publicación y un LR exige al menos 30 (Reglamento de la Ley N° 19.886, art. 46). Recalcula el Cronograma.",
      },
      {
        path: "findings.closing-date-1",
        message:
          "Hallazgo bloqueante: El cierre de ofertas (20-01-2027) ya pasó y no deja plazo para ofertar.",
      },
    ]);
  });

  it("refuses a tender without its Requerimiento or its Partidas", () => {
    expect(paths({ ...demoTender, requirement: undefined })).toEqual([
      "requirement",
    ]);
    expect(paths({ ...demoTender, items: undefined })).toEqual([
      "items",
      "findings.minimum-content-1",
    ]);
  });
});

describe("the public view of a tender", () => {
  it("never carries the private parts", () => {
    const view = publicTender({
      ...demoTender,
      findings: [],
      sources: {
        "general.name": { attachmentId: "a1", page: 2, quote: "Nombre" },
      },
    });

    expect(Object.keys(view).sort()).toEqual([
      "annexes",
      "bases",
      "budget",
      "criteria",
      "general",
      "items",
      "procedure",
      "requisites",
      "schedule",
      "technicalOffer",
    ]);
  });
});

describe("publishing the places a Criterio takes its evidence from", () => {
  const sourced = (sources: PlaceRef[]) => ({
    ...demoTender,
    criteria: {
      ...demoTender.criteria,
      items: demoTender.criteria.items.map((item) =>
        item.id === "c-technical" ? { ...item, sources } : item,
      ),
    },
  });

  it("accepts sources that each name one technical section, Anexo or field of the draft", () => {
    const data = sourced([
      { kind: "technical-section", id: "metodologia" },
      { kind: "annex", id: "anexo-1" },
      { kind: "annex-field", id: "maquinaria" },
    ]);

    expect(tenderDocument.safeParse(data).error?.issues ?? []).toEqual([]);
    expect(publishIssues(data, now)).toEqual([]);
  });

  it("refuses a source the draft no longer has, at its path", () => {
    const data = sourced([
      { kind: "technical-section", id: "metodologia" },
      { kind: "annex-field", id: "certificado" },
    ]);

    expect(publishIssues(data, now)).toEqual([
      {
        path: "criteria.items.2.sources.1",
        message:
          "El Criterio «Propuesta técnica» toma evidencia del campo «certificado» de los Anexos, que la Licitación no tiene.",
      },
    ]);
  });

  it("refuses a source that two places of the draft hold", () => {
    const data = {
      ...sourced([{ kind: "annex-field", id: "rut" }]),
      annexes: [
        ...demoTender.annexes,
        {
          id: "anexo-4",
          title: "Socios",
          fields: [
            {
              id: "rut",
              label: "RUT del socio",
              type: "text" as const,
              required: true,
            },
          ],
        },
      ],
    };

    expect(publishIssues(data, now)).toEqual([
      {
        path: "criteria.items.2.sources.0",
        message:
          "El Criterio «Propuesta técnica» toma evidencia del campo «rut» de los Anexos, que está en más de un Anexo.",
      },
    ]);
  });
});

it("refuses KAI and direct publication without confirmation of the new budget", () => {
  for (const actor of ["kai", "user"] as const) {
    expect(() =>
      checkPublish({ status: "draft", data: demoTender }, actor, now),
    ).toThrow(Rejected);
    expect(() =>
      checkPublish(
        { status: "draft", data: demoTender, confirmedAmount: 125000000 },
        actor,
        now,
      ),
    ).toThrow(Rejected);
  }
});
