import { isDeepStrictEqual } from "node:util";
import { describe, expect, expectTypeOf, it } from "vitest";
import { costingOf } from "../src/tenders/costing";
import { DEMO_PUBLISHED_AT, demoTender } from "../src/tenders/demo";
import { chileanHolidays, type HolidayCalendar } from "../src/tenders/holidays";
import { procedureTiers } from "../src/tenders/norm";
import {
  calendarSchedule,
  classifyProcedure,
  utmLabel,
  utmValue,
} from "../src/tenders/planning";
import {
  applyTenderWrite,
  findPending,
  publicTender,
  publishIssues,
} from "../src/tenders/rules";
import {
  instant,
  tenderDocument,
  tenderWrite,
  type TenderDocument,
  type TenderWrite,
} from "../src/tenders/schema";

const minimumTerm = "Reglamento de la Ley N° 19.886, art. 46";

const mandatoryAnalysis =
  "El análisis técnico y económico es obligatorio (Reglamento de la Ley N° 19.886, art. 31).";

const utm = utmValue.parse(69771);

const now = new Date(DEMO_PUBLISHED_AT);

const classify = (
  referenceBudget: Parameters<typeof classifyProcedure>[0]["referenceBudget"],
  greatComplexity: boolean | "unknown" = false,
) => classifyProcedure({ referenceBudget, publication: now, greatComplexity });

const february = new Date("2027-02-15T12:00:00-03:00");

const financeMissing = {
  pending: {
    role: "finance",
    reason:
      "Pide a Finanzas el valor de la UTM de febrero de 2027, que publica el SII, para fijar el Tramo.",
  },
};

const tierOf = (amountInUtm: number) =>
  classifyProcedure({
    referenceBudget: amountInUtm * 72802,
    publication: now,
    greatComplexity: false,
  });

describe("classifying the procedure by UTM", () => {
  it("classifies 3,000 UTM as LP with a 20 day minimum term", () => {
    expect(classify(218406000)).toEqual({
      procedure: {
        utm: 3000,
        utmValue: 72802,
        type: "LP",
        article: minimumTerm,
        awardLines: 1,
        mandatoryAnalysis: false,
      },
      minDays: 20,
      warnings: [],
    });
  });

  it("classifies 6,000 UTM as LR with 30 days and the mandatory analysis", () => {
    expect(classify(436812000)).toEqual({
      procedure: {
        utm: 6000,
        utmValue: 72802,
        type: "LR",
        article: minimumTerm,
        awardLines: 1,
        mandatoryAnalysis: true,
      },
      minDays: 30,
      warnings: [mandatoryAnalysis],
    });
  });

  it("leaves the tier pending while the Presupuesto referencial is", () => {
    const budget = {
      pending: {
        role: "procurement" as const,
        reason: "Faltan precios.",
      },
    };

    expect(classify(budget)).toEqual({
      procedure: { utm: budget, awardLines: 1, mandatoryAnalysis: budget },
      minDays: budget,
      warnings: [],
    });
  });
});

describe("deciding whether the technical and economic analysis is mandatory", () => {
  it("makes it mandatory a peso above 5,000 UTM, though the amount shows 5,000", () => {
    const classification = classify(364010001);

    expect(classification).toMatchObject({
      procedure: { type: "LR", mandatoryAnalysis: true },
      warnings: [mandatoryAnalysis],
    });
    expect(classification.procedure.utm).toBeGreaterThan(5000);
    expect(utmLabel(364010001, utmValue.parse(72802))).toBe("5.000,00 UTM");
  });

  it("leaves it optional at exactly 5,000 UTM without great complexity", () => {
    expect(classify(364010000)).toMatchObject({
      procedure: { utm: 5000, type: "LR", mandatoryAnalysis: false },
      warnings: [],
    });
  });

  it("makes it mandatory for an evaluation of great complexity below 5,000 UTM", () => {
    expect(classify(218406000, true)).toMatchObject({
      procedure: { type: "LP", mandatoryAnalysis: true },
      warnings: [mandatoryAnalysis],
    });
  });

  it("decides above 5,000 UTM without knowing the complexity", () => {
    expect(
      classifyProcedure({
        referenceBudget: 364010001,
        publication: now,
        greatComplexity: "unknown",
      }),
    ).toMatchObject({
      procedure: { mandatoryAnalysis: true },
    });
  });

  it("leaves it pending for legal when it depends on an unknown complexity", () => {
    expect(
      classifyProcedure({
        referenceBudget: 364010000,
        publication: now,
        greatComplexity: "unknown",
      }),
    ).toMatchObject({
      procedure: {
        mandatoryAnalysis: {
          pending: {
            role: "legal",
            reason:
              "Indica si la evaluación de las ofertas es de gran complejidad: hasta 5.000 UTM, solo así el análisis técnico y económico es obligatorio (Reglamento de la Ley N° 19.886, art. 31).",
          },
        },
      },
      warnings: [],
    });
  });
});

const serviceAt = (referenceBudget: number) => {
  const items = [
    { id: "p1", description: "Servicio completo", unit: "gl", quantity: 1 },
  ];
  const supply = {
    kind: "labor" as const,
    description: "Servicio",
    unit: "gl",
    yield: 1,
    price: {
      amount: referenceBudget,
      source: { kind: "user" as const, correctedOn: "2026-12-18" },
    },
  };

  return {
    items,
    costing: costingOf(items, {
      p1: { supplies: [supply], overheadPct: 0, profitPct: 0 },
    }),
  };
};

const costedAt = (referenceBudget: number) => ({
  ...demoTender,
  ...serviceAt(referenceBudget),
});

describe("holding publication on the mandatory analysis", () => {
  const written = (greatComplexity: boolean | "unknown") =>
    applyTenderWrite(
      { status: "draft", data: costedAt(218406000) },
      "budget-estimator",
      {
        part: "procedure",
        value: classify(218406000, greatComplexity).procedure,
      },
    );

  it("refuses to publish while great complexity is unknown at 3,000 UTM", () => {
    expect(publishIssues(written("unknown"), now)).toEqual([
      {
        path: "procedure.mandatoryAnalysis",
        message: "Dato pendiente: legal.",
      },
    ]);
  });

  it("publishes once the great complexity is known", () => {
    expect(publishIssues(written(true), now)).toEqual([]);
    expect(publishIssues(written(false), now)).toEqual([]);
  });

  const dutyMissing = {
    path: "procedure.mandatoryAnalysis",
    message:
      "Un monto en UTM lleva si el análisis técnico y económico es obligatorio.",
  };

  it("refuses to rewrite the amount in UTM without its duty", () => {
    expect(() =>
      applyTenderWrite(
        { status: "draft", data: written("unknown") },
        "budget-estimator",
        {
          part: "procedure",
          value: {
            utm: 218406000 / 72802,
            utmValue: 72802,
            type: "LP",
            article: minimumTerm,
            awardLines: 1,
          },
        },
      ),
    ).toThrow(expect.objectContaining({ status: 422, issues: [dutyMissing] }));
  });

  it("still reads a procedure stored without its duty and holds publication on it", () => {
    const stored = tenderDocument.parse({
      ...costedAt(218406000),
      procedure: {
        utm: 3000,
        utmValue: 72802,
        type: "LP",
        article: minimumTerm,
      },
    });

    expect(publishIssues(stored, now)).toEqual([dutyMissing]);
  });

  const statedOptional = (referenceBudget: number) =>
    applyTenderWrite(
      { status: "draft", data: costedAt(referenceBudget) },
      "budget-estimator",
      {
        part: "procedure",
        value: {
          ...classify(referenceBudget).procedure,
          mandatoryAnalysis: false,
        },
      },
    );

  const analysisRequired = {
    path: "procedure.mandatoryAnalysis",
    message:
      "Sobre 5.000 UTM el análisis técnico y económico es obligatorio (Reglamento de la Ley N° 19.886, art. 31).",
  };

  it("refuses to write the analysis stated optional a peso above 5,000 UTM", () => {
    expect(() => statedOptional(364010001)).toThrow(
      expect.objectContaining({ status: 422, issues: [analysisRequired] }),
    );
  });

  it("refuses to publish the analysis stored optional a peso above 5,000 UTM with the same error", () => {
    const stored = tenderDocument.parse({
      ...costedAt(364010001),
      procedure: {
        ...classify(364010001).procedure,
        mandatoryAnalysis: false,
      },
    });

    expect(publishIssues(stored, now)).toEqual([analysisRequired]);
  });

  it("publishes the analysis stated optional at exactly 5,000 UTM", () => {
    expect(publishIssues(statedOptional(364010000), now)).toEqual([]);
  });

  it("still writes a pending amount in UTM without its duty", () => {
    expect(
      tenderWrite.safeParse({
        part: "procedure",
        value: { utm: financeMissing, awardLines: 1 },
      }).success,
    ).toBe(true);
  });
});

describe("binding the Tramo to the Presupuesto referencial", () => {
  const estimate = (data: TenderDocument, write: TenderWrite) =>
    applyTenderWrite({ status: "draft", data }, "budget-estimator", write);
  const costed = (data: TenderDocument, referenceBudget: number) => {
    const { items, costing } = serviceAt(referenceBudget);

    return estimate({ ...data, items }, { part: "costing", value: costing });
  };
  const classified = (data: TenderDocument, referenceBudget: number) =>
    estimate(data, {
      part: "procedure",
      value: classify(referenceBudget).procedure,
    });
  const staleTier = {
    path: "procedure",
    message:
      "El Tramo no corresponde al Presupuesto referencial. Recalcula el Tramo y el Cronograma.",
  };

  it("holds publication when a price correction moves the Presupuesto referencial past the tier", () => {
    const lp = classified(costed(demoTender, 218406000), 218406000);

    expect(lp.procedure).toMatchObject({
      utm: 3000,
      type: "LP",
      mandatoryAnalysis: false,
    });
    expect(publishIssues(lp, now)).toEqual([]);

    const corrected = costed(lp, 436812000);

    expect(publishIssues(corrected, now)).toEqual([staleTier]);
    expect(classify(436812000).procedure).toMatchObject({
      utm: 6000,
      type: "LR",
      mandatoryAnalysis: true,
    });
    expect(publishIssues(classified(corrected, 436812000), now)).toEqual([]);
  });

  it("holds publication when a correction a peso past 5,000 UTM keeps the LR but makes the analysis mandatory", () => {
    const optional = classified(costed(demoTender, 364010000), 364010000);

    expect(optional.procedure).toMatchObject({
      type: "LR",
      mandatoryAnalysis: false,
    });
    expect(publishIssues(costed(optional, 364010001), now)).toEqual([
      staleTier,
    ]);
  });

  it("leaves a pending amount to its Pendiente", () => {
    const missing = {
      pending: { role: "procurement" as const, reason: "Faltan precios." },
    };

    expect(
      publishIssues(
        {
          ...demoTender,
          costing: { ...demoTender.costing, referenceBudget: missing },
        },
        now,
      ),
    ).toEqual([
      {
        path: "costing.referenceBudget",
        message: "Dato pendiente: procurement.",
      },
    ]);
    expect(
      publishIssues(
        {
          ...demoTender,
          procedure: classify(missing).procedure,
        },
        now,
      ),
    ).toEqual([
      { path: "procedure.utm", message: "Dato pendiente: procurement." },
      {
        path: "procedure.mandatoryAnalysis",
        message: "Dato pendiente: procurement.",
      },
    ]);
  });

  it("holds publication when the Cronograma keeps a lower tier's term after the Tramo is recalculated", () => {
    const publication = "2026-12-21T12:00:00-03:00";
    const publishedAt = new Date(publication);
    const scheduled = (data: TenderDocument, referenceBudget: number) =>
      estimate(data, {
        part: "schedule",
        value: {
          ...calendarSchedule(
            publication,
            classify(referenceBudget),
            chileanHolidays,
          ),
          award: "2027-03-01T15:00:00-03:00",
        },
      });
    const lp = scheduled(
      classified(costed(demoTender, 218406000), 218406000),
      218406000,
    );

    expect(lp.schedule?.closing).toBe("2027-01-11T15:00:00-03:00");
    expect(publishIssues(lp, publishedAt)).toEqual([]);

    const lr = classified(costed(lp, 436812000), 436812000);

    expect(publishIssues(lr, publishedAt)).toEqual([
      {
        path: "schedule.closing",
        message:
          "El cierre queda a 21 días de la publicación y un LR exige al menos 30 (Reglamento de la Ley N° 19.886, art. 46). Recalcula el Cronograma.",
      },
    ]);
    expect(publishIssues(scheduled(lr, 436812000), publishedAt)).toEqual([]);
  });

  it.each([
    [
      "2026-12-01T12:00:00-03:00",
      "2026-12-01T12:00:00-03:00",
      "2026-12-31T15:00:00-03:00",
      [],
    ],
    [
      "2026-12-01T12:00:00-03:00",
      "2026-12-19T12:00:00-03:00",
      "2026-12-31T15:00:00-03:00",
      ["schedule.closing"],
    ],
    [
      "2026-12-18T12:00:00-03:00",
      "2026-12-18T12:00:00-03:00",
      "2027-01-17T15:00:00-03:00",
      [],
    ],
    [
      "2026-12-18T12:00:00-03:00",
      "2026-12-19T02:00:00Z",
      "2027-01-17T15:00:00-03:00",
      [],
    ],
    [
      "2026-12-18T12:00:00-03:00",
      "2026-12-18T12:00:00-03:00",
      "2027-01-16T15:00:00-03:00",
      ["schedule.closing"],
    ],
  ])(
    "counts the LR term planned from %s, published at %s, to %s in Chilean calendar days",
    (publication, publishedAt, closing, paths) => {
      const schedule = {
        ...demoTender.schedule,
        publication,
        questionsStart: publication,
        questionsEnd: publication,
        siteVisit: publication,
        answersPublication: publication,
        closing,
      };

      expect(
        publishIssues({ ...demoTender, schedule }, new Date(publishedAt)).map(
          (issue) => issue.path,
        ),
      ).toEqual(paths);
    },
  );

  it.each(["publication", "closing"])(
    "leaves a pending %s to its Pendiente",
    (date) => {
      const missing = {
        pending: { role: "procurement" as const, reason: "Falta la fecha." },
      };

      expect(
        publishIssues(
          {
            ...demoTender,
            schedule: { ...demoTender.schedule, [date]: missing },
          },
          now,
        ),
      ).toEqual([
        {
          path: "schedule." + date,
          message: "Dato pendiente: procurement.",
        },
      ]);
    },
  );

  it("holds publication when the type is not the tier of the amount", () => {
    const lr = classify(436812000).procedure;

    expect(
      publishIssues(
        estimate(costed(demoTender, 436812000), {
          part: "procedure",
          value: { ...lr, type: "LP" },
        }),
        now,
      ),
    ).toEqual([staleTier]);
  });

  it("holds publication when no Presupuesto referencial fixes the tier", () => {
    expect(publishIssues({ ...demoTender, costing: undefined }, now)).toEqual([
      staleTier,
    ]);
  });

  const utmValueMissing = {
    path: "procedure.utmValue",
    message:
      "Un monto en UTM lleva el valor en pesos de la UTM con que se calculó.",
  };

  it("refuses to write an amount in UTM without the UTM value it was computed at", () => {
    const unbound = { ...classify(218406000).procedure, utmValue: undefined };

    expect(() =>
      estimate(demoTender, { part: "procedure", value: unbound }),
    ).toThrow(
      expect.objectContaining({ status: 422, issues: [utmValueMissing] }),
    );
  });

  it("still reads a Tramo stored without its UTM value and holds publication on it", () => {
    const stored = tenderDocument.parse({
      ...demoTender,
      procedure: {
        utm: 6593,
        type: "LR",
        article: minimumTerm,
        mandatoryAnalysis: true,
      },
    });

    expect(publishIssues(stored, now)).toEqual([utmValueMissing]);
  });
});

describe("binding the Tramo to SII's UTM of the month it publishes in", () => {
  const december = new Date("2026-12-19T12:00:00-03:00");
  const wrongUtm = (month: string, pesos: string) => ({
    path: "procedure.utmValue",
    message:
      "El Tramo no usa la UTM de " +
      month +
      ", que el SII fija en CLP " +
      pesos +
      ". Recalcula el Tramo y el Cronograma.",
  });
  const closingOn = (data: TenderDocument, closing: string) => ({
    ...data,
    schedule: {
      ...demoTender.schedule,
      closing,
      opening: closing,
      award: closing,
    },
  });

  it.each([
    ["2026-11-30T12:00:00-03:00", 72440],
    ["2026-12-01T02:59:59Z", 72440],
    ["2026-12-01T03:00:00Z", 72802],
    ["2026-12-31T23:59:59-03:00", 72802],
    ["2027-01-04T12:00:00-03:00", 73239],
  ])(
    "classifies a publication at %s with SII's UTM of CLP %i for its month in Chile",
    (publication, pesos) => {
      expect(
        classifyProcedure({
          referenceBudget: 460000000,
          publication: new Date(publication),
          greatComplexity: false,
        }).procedure,
      ).toMatchObject({ utm: 460000000 / pesos, utmValue: pesos });
    },
  );

  it("classifies CLP 364,010,001 as an LR with the analysis mandatory at SII's UTM for December 2026", () => {
    expect(
      classifyProcedure({
        referenceBudget: 364010001,
        publication: december,
        greatComplexity: false,
      }),
    ).toMatchObject({
      procedure: { utmValue: 72802, type: "LR", mandatoryAnalysis: true },
      minDays: 30,
    });
  });

  it("leaves the amount pending for finance in a month SII's table lacks", () => {
    expect(
      classifyProcedure({
        referenceBudget: 364010001,
        publication: february,
        greatComplexity: false,
      }),
    ).toEqual({
      procedure: {
        utm: financeMissing,
        awardLines: 1,
        mandatoryAnalysis: financeMissing,
      },
      minDays: financeMissing,
      warnings: [],
    });
  });

  it("refuses to publish a Tramo classified at a UTM other than SII's for the month", () => {
    const typedRate = {
      ...costedAt(364010001),
      procedure: {
        utm: 364010001 / 73000,
        utmValue: 73000,
        type: "LP" as const,
        article: minimumTerm,
        awardLines: 1 as const,
        mandatoryAnalysis: false,
      },
    };

    expect(publishIssues(typedRate, december)).toEqual([
      wrongUtm("diciembre de 2026", "72.802"),
    ]);
  });

  it("publishes the demo in December 2026 and refuses it in January 2027 until the Tramo is recalculated", () => {
    const later = closingOn(demoTender, "2027-02-26T15:00:00-03:00");

    expect(publishIssues(later, december)).toEqual([]);
    expect(publishIssues(later, new Date("2027-01-04T12:00:00-03:00"))).toEqual(
      [wrongUtm("enero de 2027", "73.239")],
    );
  });

  it("refuses to publish in a month SII's table lacks and asks Finanzas for its UTM", () => {
    expect(
      publishIssues(
        closingOn(demoTender, "2027-03-31T15:00:00-03:00"),
        february,
      ),
    ).toEqual([
      { path: "procedure.utmValue", message: financeMissing.pending.reason },
    ]);
  });
});

describe("converting the Presupuesto referencial to UTM", () => {
  it("records the Presupuesto referencial divided by the UTM value", () => {
    expect(classify(460000000)).toMatchObject({
      procedure: { utm: 460000000 / 72802 },
    });
  });

  it("never rounds an amount up into the next tier", () => {
    expect(classify(7280199)).toMatchObject({
      procedure: { utm: 7280199 / 72802, type: "L1" },
    });
  });

  it.each([
    [7280199, "L1"],
    [7280200, "LE"],
    [72801999, "LE"],
    [72802000, "LP"],
    [364009999, "LP"],
    [364010000, "LR"],
  ])(
    "puts CLP %i at CLP 72,802 per UTM in the %s tier by exact pesos",
    (budget, type) => {
      expect(classify(budget)).toMatchObject({ procedure: { type } });
    },
  );

  it("records a positive amount below a hundredth of a UTM as its true value in the first tier", () => {
    const classification = classify(1);

    expect(classification).toMatchObject({
      procedure: { utm: 1 / 72802, type: "L1" },
    });
    expect(
      tenderWrite.safeParse({
        part: "procedure",
        value: classification.procedure,
      }).success,
    ).toBe(true);
  });

  it("leaves a Presupuesto referencial of zero without a tier", () => {
    const zero = {
      pending: {
        role: "procurement",
        reason:
          "El Presupuesto referencial es cero y no fija un tramo. Revisa cantidades y precios.",
      },
    };

    expect(classify(0)).toMatchObject({
      procedure: { utm: zero },
      minDays: zero,
    });
  });

  it.each([0, -69771, 69771.5])("refuses a UTM value of %d", (value) => {
    expect(utmValue.safeParse(value).success).toBe(false);
  });
});

describe("recording a procedure whose amount is pending", () => {
  const classification = classifyProcedure({
    referenceBudget: 1000000,
    publication: february,
    greatComplexity: false,
  });
  const publication = {
    pending: {
      role: "procurement" as const,
      reason: "Falta la fecha de publicación prevista.",
    },
  };

  it("writes the procedure with its finance Pendiente and no tier or article", () => {
    expect(
      tenderWrite.safeParse({
        part: "procedure",
        value: classification.procedure,
      }).success,
    ).toBe(true);
    expect(classification.procedure).not.toHaveProperty("type");
    expect(classification.procedure).not.toHaveProperty("article");
  });

  it("keeps the owners of the publication date and the UTM value in the schedule", () => {
    const schedule = calendarSchedule(
      publication,
      classification,
      chileanHolidays,
    );

    expect(schedule).toMatchObject({
      publication,
      questionsStart: publication,
      questionsEnd: financeMissing,
      answersPublication: financeMissing,
      closing: financeMissing,
      opening: financeMissing,
    });
    expect(
      tenderWrite.safeParse({ part: "schedule", value: schedule }).success,
    ).toBe(true);
    expect(
      findPending({ procedure: classification.procedure, schedule }),
    ).toEqual(
      expect.arrayContaining([
        { path: "procedure.utm", message: "Dato pendiente: finance." },
        {
          path: "schedule.publication",
          message: "Dato pendiente: procurement.",
        },
        { path: "schedule.closing", message: "Dato pendiente: finance." },
      ]),
    );
  });

  it("still reads a procedure stored with a pending amount and its type", () => {
    expect(
      tenderWrite.safeParse({
        part: "procedure",
        value: { utm: financeMissing, type: "LR", article: minimumTerm },
      }).success,
    ).toBe(true);
  });

  it("types an amount in UTM only with its type and article", () => {
    type Procedure = NonNullable<TenderDocument["procedure"]>;
    type Finance = { pending: { role: "finance"; reason: string } };

    expectTypeOf<{ utm: number }>().not.toExtend<Procedure>();
    expectTypeOf<{ utm: number; type: "LR" }>().not.toExtend<Procedure>();
    expectTypeOf<{ utm: number; article: string }>().not.toExtend<Procedure>();
    expectTypeOf<{
      utm: number;
      type: "LR";
      article: string;
    }>().toExtend<Procedure>();
    expectTypeOf<{ utm: Finance }>().toExtend<Procedure>();
    expectTypeOf<{
      utm: Finance;
      type: "LR";
      article: string;
    }>().toExtend<Procedure>();
    expectTypeOf<Procedure["type"]>().toEqualTypeOf<
      "L1" | "LE" | "LP" | "LQ" | "LR" | undefined
    >();
  });

  it("resolves a pending amount only by replacing the whole procedure", () => {
    type Procedure = NonNullable<TenderDocument["procedure"]>;

    expectTypeOf<Procedure>().toEqualTypeOf<Readonly<Procedure>>();
  });

  it.each([
    { utm: 6000, utmValue: 69771, mandatoryAnalysis: true },
    { utm: 6000, utmValue: 69771, type: "LR", mandatoryAnalysis: true },
    {
      utm: 6000,
      utmValue: 69771,
      article: minimumTerm,
      mandatoryAnalysis: true,
    },
  ])(
    "refuses the amount in UTM of %o without its type and article",
    (value) => {
      expect(
        tenderWrite
          .safeParse({ part: "procedure", value })
          .error?.issues.map(({ path, message }) => ({
            path: path.join("."),
            message,
          })),
      ).toEqual([
        {
          path: "value",
          message: "Un monto en UTM lleva su tipo y su artículo.",
        },
      ]);
    },
  );
});

describe("citing the article the norm table gives for the type", () => {
  const issuesOf = (value: unknown) =>
    tenderWrite
      .safeParse({ part: "procedure", value })
      .error?.issues.map(({ path, message }) => ({
        path: path.join("."),
        message,
      }));

  it.each(procedureTiers.map((tier) => [tier.type, tier.fromUtm + 1]))(
    "writes the article the classification gives a %s",
    (_, amountInUtm) => {
      expect(issuesOf(tierOf(amountInUtm).procedure)).toBeUndefined();
    },
  );

  it.each([
    [
      "LR",
      "DS 661, art. 999",
      "El artículo de un LR es el que da la tabla de normas: Reglamento de la Ley N° 19.886, art. 46.",
    ],
    [
      "LQ",
      minimumTerm,
      "La tabla de normas no da artículo para LQ. Recalcula el Tramo.",
    ],
  ])("refuses an %s that cites %s", (type, article, message) => {
    expect(
      issuesOf({ ...classify(436812000).procedure, type, article }),
    ).toEqual([{ path: "value.article", message }]);
  });
});

describe("showing the amount in UTM", () => {
  it.each([
    [1, "<0,01 UTM"],
    [697, "<0,01 UTM"],
    [698, "0,01 UTM"],
    [20234, "0,29 UTM"],
    [6977099, "99,99 UTM"],
    [460000000, "6.592,99 UTM"],
    [418626000, "6.000,00 UTM"],
    [9007199254739647, "129.096.605.391,05 UTM"],
  ])(
    "shows CLP %i at CLP 69,771 per UTM as %s, cut to hundredths",
    (pesos, label) => {
      expect(utmLabel(pesos, utm)).toBe(label);
    },
  );
});

describe("recording a single award line", () => {
  const procedure = { ...demoTender.procedure, awardLines: 1 as const };

  it("accepts one award line in the procedure", () => {
    expect(
      tenderWrite.safeParse({ part: "procedure", value: procedure }).success,
    ).toBe(true);
  });

  it("refuses more than one award line", () => {
    expect(
      tenderWrite
        .safeParse({
          part: "procedure",
          value: { ...procedure, awardLines: 2 },
        })
        .error?.issues.map((issue) => issue.path.join(".")),
    ).toEqual(["value.awardLines"]);
  });

  it("keeps a procedure written before the field valid", () => {
    expect(
      tenderWrite.safeParse({ part: "procedure", value: demoTender.procedure })
        .success,
    ).toBe(true);
  });

  it("shows the award line to suppliers", () => {
    expect(
      publicTender({ ...demoTender, procedure }).procedure.awardLines,
    ).toBe(1);
  });
});

describe("showing the procedure to suppliers", () => {
  it("shows the tier and the duty without the amount that reveals the Presupuesto referencial", () => {
    expect(
      publicTender({ ...demoTender, procedure: classify(218406001).procedure })
        .procedure,
    ).toEqual({
      type: "LP",
      article: minimumTerm,
      awardLines: 1,
      mandatoryAnalysis: false,
    });
  });

  it("still shows a tender published before the duty was recorded", () => {
    expect(
      publicTender({
        ...demoTender,
        procedure: { utm: 6593, type: "LR", article: minimumTerm },
      }).procedure,
    ).toEqual({ type: "LR", article: minimumTerm });
  });
});

describe("calendaring the schedule in Chile time", () => {
  const publication = "2026-12-18T12:00:00-03:00";
  const award = {
    pending: {
      role: "procurement",
      reason:
        "Fija la fecha de adjudicación según la disponibilidad de la comisión evaluadora.",
    },
  };
  const calendarDays = (from: string, to: string) =>
    (Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000;

  it("proposes at least 20 calendar days to close an LP of 3,000 UTM", () => {
    const schedule = calendarSchedule(
      publication,
      tierOf(3000),
      chileanHolidays,
    );

    expect(schedule).toEqual({
      publication,
      questionsStart: publication,
      questionsEnd: "2026-12-24T15:00:00-03:00",
      answersPublication: "2026-12-31T15:00:00-03:00",
      closing: "2027-01-07T15:00:00-03:00",
      opening: "2027-01-07T16:00:00-03:00",
      award,
    });
    expect(calendarDays(publication, "2027-01-07")).toBe(20);
  });

  it("proposes 30 days for an LR of 6,000 UTM and moves a Sunday closing to Monday", () => {
    const schedule = calendarSchedule(
      publication,
      tierOf(6000),
      chileanHolidays,
    );

    expect(schedule).toMatchObject({
      questionsEnd: "2026-12-28T15:00:00-03:00",
      answersPublication: "2027-01-07T15:00:00-03:00",
      closing: "2027-01-18T15:00:00-03:00",
      opening: "2027-01-18T16:00:00-03:00",
    });
    expect(calendarDays(publication, "2027-01-18")).toBeGreaterThanOrEqual(30);
  });

  it("uses the Chilean offset of each date across the end of daylight saving time", () => {
    expect(
      calendarSchedule(
        "2027-03-25T10:00:00-03:00",
        tierOf(3000),
        chileanHolidays,
      ),
    ).toMatchObject({
      questionsEnd: "2027-03-31T15:00:00-03:00",
      answersPublication: "2027-04-07T15:00:00-04:00",
      closing: "2027-04-14T15:00:00-04:00",
    });
  });

  it("counts from the publication date in Chile, not in UTC", () => {
    expect(
      calendarSchedule("2026-12-19T02:00:00Z", tierOf(3000), chileanHolidays),
    ).toMatchObject({
      publication: "2026-12-19T02:00:00Z",
      questionsStart: "2026-12-19T02:00:00Z",
      closing: "2027-01-07T15:00:00-03:00",
    });
  });

  it("keeps the milestones of a short term in order on weekdays", () => {
    expect(
      calendarSchedule(publication, tierOf(50), chileanHolidays),
    ).toMatchObject({
      questionsEnd: "2026-12-21T15:00:00-03:00",
      answersPublication: "2026-12-22T15:00:00-03:00",
      closing: "2026-12-24T15:00:00-03:00",
    });
  });

  it("keeps the last third of the term after answers moved off a weekend", () => {
    const schedule = calendarSchedule(
      "2026-12-20T12:00:00-03:00",
      tierOf(6000),
      chileanHolidays,
    );

    expect(schedule).toMatchObject({
      answersPublication: "2027-01-11T15:00:00-03:00",
      closing: "2027-01-21T15:00:00-03:00",
      opening: "2027-01-21T16:00:00-03:00",
    });
  });

  it("writes a schedule part the tender schema accepts", () => {
    expect(
      tenderWrite.safeParse({
        part: "schedule",
        value: calendarSchedule(publication, tierOf(6000), chileanHolidays),
      }).success,
    ).toBe(true);
  });

  it("leaves pending the dates the tender schema cannot record", () => {
    const outOfRange = {
      pending: {
        role: "procurement",
        reason:
          "La fecha propuesta queda fuera de las que la Licitación puede registrar. Revisa la fecha de publicación prevista.",
      },
    };
    const schedule = calendarSchedule("9999-12-15T12:00:00Z", tierOf(3000), {
      from: "9999-01-01",
      to: "+010000-12-31",
      holidays: new Set(),
    });

    expect(schedule).toMatchObject({
      questionsEnd: "9999-12-21T15:00:00-03:00",
      answersPublication: "9999-12-28T15:00:00-03:00",
      closing: outOfRange,
      opening: outOfRange,
    });
    expect(
      tenderWrite.safeParse({ part: "schedule", value: schedule }).success,
    ).toBe(true);
  });

  it("leaves every date pending without a planned publication", () => {
    const missing = {
      pending: {
        role: "procurement" as const,
        reason: "Falta la fecha de publicación prevista.",
      },
    };

    expect(calendarSchedule(missing, tierOf(3000), chileanHolidays)).toEqual({
      publication: missing,
      questionsStart: missing,
      questionsEnd: missing,
      answersPublication: missing,
      closing: missing,
      opening: missing,
      award,
    });
  });

  it("leaves the term pending while the tier is", () => {
    const missing = financeMissing;
    const classification = classifyProcedure({
      referenceBudget: 460000000,
      publication: february,
      greatComplexity: false,
    });

    expect(
      calendarSchedule(publication, classification, chileanHolidays),
    ).toEqual({
      publication,
      questionsStart: publication,
      questionsEnd: missing,
      answersPublication: missing,
      closing: missing,
      opening: missing,
      award,
    });
  });
});

describe("keeping the milestones off Chilean public holidays", () => {
  const legal = (reason: string) => ({ pending: { role: "legal", reason } });
  const uncovered = legal(
    "El calendario de feriados cubre del 2026-01-01 al 2028-12-31 y el plazo sale de esas fechas. Confirma los feriados para fijar el cierre.",
  );

  it("moves a closing that falls on New Year's Day to the next working day", () => {
    const schedule = calendarSchedule(
      "2026-12-20T12:00:00-03:00",
      tierOf(100),
      chileanHolidays,
    );

    expect(schedule).toMatchObject({
      closing: "2027-01-04T15:00:00-03:00",
      opening: "2027-01-04T16:00:00-03:00",
    });
    expect(
      applyTenderWrite({ status: "draft", data: {} }, "budget-estimator", {
        part: "schedule",
        value: schedule,
      }).schedule,
    ).toEqual(schedule);
  });

  it("moves the end of questions off Christmas and keeps the closing after the term", () => {
    expect(
      calendarSchedule(
        "2026-12-22T12:00:00-03:00",
        tierOf(500),
        chileanHolidays,
      ),
    ).toMatchObject({
      questionsEnd: "2026-12-28T15:00:00-03:00",
      answersPublication: "2026-12-29T15:00:00-03:00",
      closing: "2027-01-04T15:00:00-03:00",
    });
  });

  it("leaves the term pending for legal without a holiday calendar", () => {
    const missing = legal(
      "Falta el calendario de feriados de Chile para fijar las fechas del plazo.",
    );

    expect(
      calendarSchedule("2026-12-18T12:00:00-03:00", tierOf(3000), undefined),
    ).toMatchObject({
      questionsEnd: missing,
      answersPublication: missing,
      closing: missing,
      opening: missing,
    });

    expect(
      calendarSchedule(
        {
          pending: {
            role: "procurement",
            reason: "Falta la fecha de publicación prevista.",
          },
        },
        tierOf(3000),
        undefined,
      ),
    ).toMatchObject({
      publication: { pending: { role: "procurement" } },
      closing: missing,
    });
  });

  it("leaves the term pending for legal when it runs past the calendar's years", () => {
    expect(
      calendarSchedule(
        "2028-12-15T12:00:00-03:00",
        tierOf(6000),
        chileanHolidays,
      ),
    ).toMatchObject({ closing: uncovered, opening: uncovered });
    expect(
      calendarSchedule(
        "2025-12-20T12:00:00-03:00",
        tierOf(50),
        chileanHolidays,
      ),
    ).toMatchObject({ questionsEnd: uncovered, closing: uncovered });
  });

  describe("walking a run of 16,000 holidays", () => {
    const dayMs = 86400000;
    const from = "2026-01-01";
    const run = Array.from({ length: 16000 }, (_, index) =>
      new Date(Date.parse(from) + index * dayMs).toISOString().slice(0, 10),
    );
    const holidays = new Set(run);
    const lastHoliday = run[run.length - 1];

    it("leaves the term pending for legal when the run outlasts the calendar", () => {
      const missing = legal(
        "El calendario de feriados cubre del 2026-01-01 al " +
          lastHoliday +
          " y el plazo sale de esas fechas. Confirma los feriados para fijar el cierre.",
      );

      expect(
        calendarSchedule("2026-06-01T12:00:00-04:00", tierOf(3000), {
          from,
          to: lastHoliday,
          holidays,
        }),
      ).toMatchObject({
        questionsEnd: missing,
        answersPublication: missing,
        closing: missing,
        opening: missing,
      });
    });

    it("ends questions on the first working day after the run", () => {
      const afterRun = Date.parse(lastHoliday) + dayMs;
      const firstWorkday = [0, 1, 2]
        .map((offset) => new Date(afterRun + offset * dayMs))
        .find((date) => ![0, 6].includes(date.getUTCDay()));
      const schedule = calendarSchedule(
        "2026-06-01T12:00:00-04:00",
        tierOf(3000),
        { from, to: "2099-12-31", holidays },
      );

      expect(schedule.questionsEnd).toEqual(
        expect.stringMatching(
          "^" + firstWorkday?.toISOString().slice(0, 10) + "T15:00:00",
        ),
      );
      expect(instant.safeParse(schedule.closing).success).toBe(true);
    });
  });

  it("writes the term pending for legal for a publication in the year 26", () => {
    const publication = "0026-06-01T12:00:00Z";
    const schedule = calendarSchedule(publication, tierOf(50), chileanHolidays);

    expect(
      applyTenderWrite({ status: "draft", data: {} }, "budget-estimator", {
        part: "schedule",
        value: schedule,
      }).schedule,
    ).toMatchObject({
      publication,
      questionsStart: publication,
      questionsEnd: uncovered,
      answersPublication: uncovered,
      closing: uncovered,
      opening: uncovered,
    });
  });
});

describe("proposing only dates the tender schema can record", () => {
  it("leaves pending a date whose Chilean offset has seconds", () => {
    const outOfRange = {
      pending: {
        role: "procurement",
        reason:
          "La fecha propuesta queda fuera de las que la Licitación puede registrar. Revisa la fecha de publicación prevista.",
      },
    };

    expect(
      calendarSchedule("1900-06-01T12:00:00Z", tierOf(3000), {
        from: "1900-01-01",
        to: "1900-12-31",
        holidays: new Set(),
      }),
    ).toMatchObject({ closing: outOfRange, opening: outOfRange });
  });
});

describe("sweeping every publication day of the holiday calendar", () => {
  const dayMs = 86400000;
  const first = Date.parse(chileanHolidays.from);
  const count = (Date.parse(chileanHolidays.to) - first) / dayMs + 1;
  const dates = Array.from({ length: count }, (_, index) =>
    new Date(first + index * dayMs).toISOString().slice(0, 10),
  );
  const between = (from: string, to: string) =>
    (Date.parse(to) - Date.parse(from)) / dayMs;
  const working = (date: string) =>
    ![0, 6].includes(new Date(date).getUTCDay()) &&
    !chileanHolidays.holidays.has(date);

  it.each([50, 500, 3000, 6000])(
    "proposes a storable schedule on working days for %i UTM",
    (amount) => {
      const tier = tierOf(amount);
      const term = Number(tier.minDays);
      const lastThird = term - Math.floor((2 * term) / 3);
      const problems = dates.flatMap((date) => {
        const schedule = calendarSchedule(
          date + "T12:00:00-03:00",
          tier,
          chileanHolidays,
        );
        const [questionsEnd, answers, closing, opening] = [
          schedule.questionsEnd,
          schedule.answersPublication,
          schedule.closing,
          schedule.opening,
        ].map((value) => instant.safeParse(value).data);
        const stored = tenderWrite.safeParse({
          part: "schedule",
          value: schedule,
        }).success;

        if (!stored) return [date + " no se puede guardar"];

        if (!questionsEnd || !answers || !closing || !opening)
          return between(date, chileanHolidays.to) > term + 10
            ? [date + " queda pendiente dentro del calendario"]
            : [];

        const [question, answer, close] = [questionsEnd, answers, closing].map(
          (value) => value.slice(0, 10),
        );
        const broken = [
          [question, answer, close].every(working) ? "" : "día inhábil",
          date < question && question < answer && answer < close
            ? ""
            : "fuera de orden",
          between(date, close) >= term ? "" : "plazo corto",
          between(answer, close) >= lastThird ? "" : "último tercio corto",
          opening === closing.replace("T15:", "T16:") ? "" : "apertura",
        ].filter(Boolean);

        return broken.length > 0 ? [date + " " + broken.join(", ")] : [];
      });

      expect(problems).toEqual([]);
    },
  );
});

describe("proposing a schedule for every publication year the tender accepts", () => {
  const dayMs = 86400000;
  const publications = [
    ...Array.from(
      { length: 9999 },
      (_, index) => String(index + 1).padStart(4, "0") + "-06-01T12:00:00Z",
    ),
    "0000-01-01T00:00:00+14:00",
    "9999-12-31T23:59:59-23:59",
  ];
  const allYears = {
    from: "0001-01-01",
    to: "9999-12-31",
    holidays: new Set<string>(),
  };
  const calendars = [chileanHolidays, allYears, undefined];
  const noCalendar = {
    pending: {
      role: "legal",
      reason:
        "Falta el calendario de feriados de Chile para fijar las fechas del plazo.",
    },
  };
  const uncovered = (calendar: HolidayCalendar) => ({
    pending: {
      role: "legal",
      reason:
        "El calendario de feriados cubre del " +
        calendar.from +
        " al " +
        calendar.to +
        " y el plazo sale de esas fechas. Confirma los feriados para fijar el cierre.",
    },
  });
  const outOfRange = {
    pending: {
      role: "procurement",
      reason:
        "La fecha propuesta queda fuera de las que la Licitación puede registrar. Revisa la fecha de publicación prevista.",
    },
  };
  const santiago = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    timeZoneName: "longOffset",
  });
  const offsetHasSeconds = (time: number) =>
    /GMT[+-]\d\d:\d\d:\d\d$/.test(santiago.format(time));

  const fallback = (
    start: number,
    end: number,
    calendar: HolidayCalendar | undefined,
  ) => {
    if (!calendar) return noCalendar;

    if (start < Date.parse(calendar.from) || end > Date.parse(calendar.to))
      return uncovered(calendar);

    return [start, end].some(offsetHasSeconds) ? outOfRange : undefined;
  };

  const milestones = (schedule: ReturnType<typeof calendarSchedule>) => [
    schedule.questionsEnd,
    schedule.answersPublication,
    schedule.closing,
    schedule.opening,
  ];

  it.each(["0001-06-01T12:00:00Z", "0026-06-01T12:00:00Z"])(
    "leaves the four dates of %s, when Chile's offset had seconds, on the exact fallback of each calendar",
    (publication) => {
      const proposed = (calendar: HolidayCalendar | undefined) =>
        milestones(calendarSchedule(publication, tierOf(3000), calendar));

      expect(proposed(chileanHolidays)).toEqual(
        Array(4).fill(uncovered(chileanHolidays)),
      );
      expect(proposed(undefined)).toEqual(Array(4).fill(noCalendar));
      expect(proposed(allYears)).toEqual(Array(4).fill(outOfRange));
    },
  );

  it.each([50, 500, 3000, 6000])(
    "proposes every date it can write within the term, or the exact fallback, for every year at %i UTM",
    (amount) => {
      const tier = tierOf(amount);
      const term = Number(tier.minDays);
      const problems = publications.flatMap((publication) =>
        calendars.flatMap((calendar) => {
          const start = Date.parse(publication);
          const end = start + (term + 10) * dayMs;
          const expected = fallback(start, end, calendar);
          const schedule = calendarSchedule(publication, tier, calendar);
          const stored = tenderWrite.safeParse({
            part: "schedule",
            value: schedule,
          }).success;
          const misplaced = milestones(schedule).filter((value) => {
            const proposed = instant.safeParse(value);

            if (!proposed.success) return !isDeepStrictEqual(value, expected);

            const days = (Date.parse(proposed.data) - start) / dayMs;

            return days <= 0 || days > term + 10;
          });

          return stored && misplaced.length === 0 ? [] : [publication];
        }),
      );

      expect(problems).toEqual([]);
    },
  );
});
