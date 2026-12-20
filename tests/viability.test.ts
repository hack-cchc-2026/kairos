import { describe, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { publicTender } from "../src/tenders/rules";
import type { PublicTender } from "../src/tenders/schema";
import { demoCompany } from "../src/offers/demo-company";
import type { CompanyProfile } from "../src/offers/company";
import { offerParts } from "../src/offers/schema";
import {
  assessArea,
  assessViability,
  recommendationOf,
  viabilityPart,
  type Evidence,
} from "../src/offers/viability";

const tender = publicTender(demoTender);
const today = "2026-12-19";

// What the analyst maps for the demo: each Requisito to the Ficha facts that prove it.
const evidence: Evidence[] = [
  { requisiteId: "r1", facts: ["identity.legalName"] },
  {
    requisiteId: "r2",
    facts: ["experience.e1", "experience.e2", "experience.e3"],
  },
  { requisiteId: "r3", facts: ["machinery.m1", "machinery.m2"] },
];

const assess = (
  overrides: {
    tender?: PublicTender;
    company?: CompanyProfile;
    evidence?: Evidence[];
  } = {},
) =>
  assessViability({
    tender,
    company: demoCompany,
    evidence,
    today,
    ...overrides,
  });

const withRegion = (region: string): PublicTender => ({
  ...tender,
  general: { ...tender.general, buyer: { ...tender.general.buyer, region } },
});

const withSchedule = (closing: string): PublicTender => ({
  ...tender,
  schedule: { ...tender.schedule, closing },
});

const withBudget = (
  available: PublicTender["budget"]["available"],
): PublicTender => ({ ...tender, budget: { available } });

describe("the viability of the demo tender for the demo company", () => {
  const result = assess();

  it("recommends participating with pending items, because a document expires before the closing", () => {
    expect(result.recommendation).toBe("participate-with-pending");
    expect(result.areas.legal.verdict).toBe("viable-with-pending");
    expect(
      result.areas.legal.checks.filter(
        (check) =>
          check.tender.path === "schedule.closing" &&
          check.status === "pending",
      ),
    ).toEqual([
      {
        status: "pending",
        tender: {
          path: "schedule.closing",
          quote: "2027-01-20T15:00:00-03:00",
        },
        company: {
          path: "legalDocuments.d3",
          quote:
            "Certificado de cumplimiento de obligaciones laborales (F30), vence el 2027-01-10",
        },
      },
    ]);
  });

  it("cites a published datum and a Ficha fact in every check that is not pending", () => {
    const checks = Object.values(result.areas).flatMap((area) => area.checks);

    expect(checks.length).toBeGreaterThan(0);
    for (const check of checks) {
      expect(check.tender.quote).not.toBe("");
      if (check.status !== "pending") expect(check.company).not.toBeNull();
    }
  });

  it("quotes each Requisito with its published description", () => {
    const technical = result.areas.technical.checks.map(
      (check) => check.tender,
    );

    expect(technical).toContainEqual({
      path: "requisites.r3",
      quote: tender.requisites[2].description,
    });
  });
});

describe("the computed rules", () => {
  it("make a tender outside the company's regions not viable in the technical area", () => {
    const result = assess({ tender: withRegion("Región de Aysén") });
    const region = result.areas.technical.checks.find(
      (check) => check.tender.path === "general.buyer.region",
    );

    expect(result.areas.technical.verdict).toBe("not-viable");
    expect(result.recommendation).toBe("decline");
    expect(region).toEqual({
      status: "unmet",
      tender: { path: "general.buyer.region", quote: "Región de Aysén" },
      company: {
        path: "regions",
        quote: "Región Metropolitana, Región de Valparaíso",
      },
    });
  });

  it("leave a region that is not one of Chile's pending, never as a refusal", () => {
    const result = assess({ tender: withRegion("Santiago Centro") });

    expect(
      result.areas.technical.checks.find(
        (check) => check.tender.path === "general.buyer.region",
      )?.status,
    ).toBe("pending");
    expect(result.recommendation).toBe("participate-with-pending");
  });

  it("match a region regardless of accents, case and its long name", () => {
    for (const region of [
      "region metropolitana",
      "Región Metropolitana de Santiago",
      "VALPARAÍSO",
    ])
      expect(
        assess({ tender: withRegion(region) }).areas.technical.checks.find(
          (check) => check.tender.path === "general.buyer.region",
        )?.status,
      ).toBe("met");
  });

  it("recommend participating when every computed rule is met and no Requisito is published", () => {
    const result = assess({
      tender: { ...tender, requisites: [] },
      company: { ...demoCompany, legalDocuments: [] },
    });

    expect(result.areas.economic.verdict).toBe("viable");
    expect(result.areas.technical.verdict).toBe("viable");
    expect(
      assess({
        tender: { ...tender, requisites: [] },
        company: {
          ...demoCompany,
          legalDocuments: [
            { id: "d1", name: "Vigencia", expiresOn: "2027-12-31" },
          ],
        },
      }).recommendation,
    ).toBe("participate");
  });

  it("make an available budget outside the company's range not viable in the economic area", () => {
    for (const available of [600000001, 79999999]) {
      const result = assess({ tender: withBudget(available) });

      expect(result.areas.economic.verdict).toBe("not-viable");
      expect(result.recommendation).toBe("decline");
    }

    expect(
      assess({ tender: withBudget(600000000) }).areas.economic.checks.find(
        (check) => check.tender.path === "budget.available",
      )?.status,
    ).toBe("met");
  });

  it("leave a pending budget as pending, never as a decision", () => {
    const result = assess({
      tender: withBudget({
        pending: { role: "finance", reason: "Sin certificado." },
      }),
    });

    expect(result.areas.economic.verdict).toBe("viable-with-pending");
  });

  it("compare documents with the closing day in Santiago, not the day written in the timestamp", () => {
    const closing = "2027-01-21T01:00:00Z";
    const legal = (expiresOn: string) =>
      assess({
        tender: { ...tender, schedule: { ...tender.schedule, closing } },
        company: {
          ...demoCompany,
          legalDocuments: [{ id: "d1", name: "F30", expiresOn }],
        },
      }).areas.legal.checks.find(
        (check) => check.company?.path === "legalDocuments.d1",
      )?.status;

    expect(legal("2027-01-20")).toBe("met");
    expect(legal("2027-01-19")).toBe("pending");
  });

  it("compare documents with today when the closing date is pending", () => {
    const closing = {
      pending: { role: "procurement" as const, reason: "Por fijar." },
    };
    const statuses = (company: CompanyProfile) =>
      assess({
        tender: { ...tender, schedule: { ...tender.schedule, closing } },
        company,
      })
        .areas.legal.checks.filter(
          (check) => check.tender.path === "schedule.closing",
        )
        .map((check) => check.status);

    expect(statuses(demoCompany)).toEqual(["met", "met", "met"]);
    expect(
      statuses({
        legalDocuments: [
          { id: "d9", name: "Vencido", expiresOn: "2026-01-01" },
        ],
      }),
    ).toEqual(["pending"]);
  });
});

describe("a Ficha de empresa that lacks data", () => {
  it("leaves every area pending and never declines on its own", () => {
    const result = assess({ company: {}, evidence: [] });

    expect(result.recommendation).toBe("participate-with-pending");
    for (const area of Object.values(result.areas)) {
      expect(area.verdict).toBe("viable-with-pending");
      expect(area.checks.every((check) => check.company === null)).toBe(true);
    }
  });

  it("leaves a Requisito without evidence pending, in the area of its published category and stage", () => {
    const result = assess({ evidence: [] });
    const r2 = result.areas.technical.checks.find(
      (check) => check.tender.path === "requisites.r2",
    );

    expect(r2).toEqual({
      status: "pending",
      tender: {
        path: "requisites.r2",
        quote: tender.requisites[1].description,
      },
      company: null,
    });
    const area = (path: string) =>
      Object.entries(result.areas).find(([, { checks }]) =>
        checks.some((check) => check.tender.path === path),
      )?.[0];

    // r1 is administrative to make an offer; r5, the guarantee, is administrative to sign the contract.
    expect(area("requisites.r1")).toBe("legal");
    expect(area("requisites.r5")).toBe("economic");
    expect(area("requisites.r4")).toBe("economic");
  });

  it("ignores evidence the Ficha does not hold or a Requisito the tender does not publish", () => {
    const result = assess({
      evidence: [
        { requisiteId: "r2", facts: ["experience.e9"] },
        { requisiteId: "r9", facts: ["identity.rut"] },
      ],
    });

    expect(result.ignored).toEqual(["r2: experience.e9", "r9"]);
    expect(
      result.areas.technical.checks.find(
        (check) => check.tender.path === "requisites.r2",
      )?.status,
    ).toBe("pending");
  });
});

describe("a Requisito the analyst maps to the Ficha", () => {
  it("stays pending with the cited facts, for the person to confirm", () => {
    const r2 = assess().areas.technical.checks.filter(
      (check) => check.tender.path === "requisites.r2",
    );

    expect(r2.map((check) => check.status)).toEqual([
      "pending",
      "pending",
      "pending",
    ]);
    expect(r2.map((check) => check.company?.path)).toEqual([
      "experience.e1",
      "experience.e2",
      "experience.e3",
    ]);
  });

  // B4: two machines required, one excavator declared. The Requisito is text
  // (ADR 0021), so the contrast is shown with the declared machinery quoted,
  // and the person decides.
  it("contrasts the machinery the tender requires with the machinery the Ficha declares, without deciding", () => {
    const oneMachine = {
      ...demoCompany,
      machinery: [
        { id: "m1", equipment: "Excavadora", quantity: 1, owned: true },
      ],
    };
    const twoRequired: PublicTender = {
      ...tender,
      requisites: tender.requisites.map((requisite) =>
        requisite.id === "r3"
          ? {
              ...requisite,
              description: "Disponer de dos máquinas excavadoras.",
            }
          : requisite,
      ),
    };
    const result = assess({
      tender: twoRequired,
      company: oneMachine,
      evidence: [{ requisiteId: "r3", facts: ["machinery.m1"] }],
    });
    const r3 = result.areas.technical.checks.filter(
      (check) => check.tender.path === "requisites.r3",
    );

    expect(r3).toEqual([
      {
        status: "pending",
        tender: {
          path: "requisites.r3",
          quote: "Disponer de dos máquinas excavadoras.",
        },
        company: expect.objectContaining({
          path: "machinery.m1",
          quote: "Excavadora: 1, propia",
        }),
      },
    ]);
    expect(result.areas.technical.verdict).not.toBe("not-viable");
  });

  it("cannot change a verdict or the recommendation, whatever fact the analyst cites", () => {
    const unrelated = assess({
      evidence: [
        { requisiteId: "r2", facts: ["identity.legalName"] },
        { requisiteId: "r5", facts: ["amountRange"] },
      ],
    });
    const none = assess({ evidence: [] });

    expect(unrelated.recommendation).toBe(none.recommendation);
    for (const area of ["economic", "technical", "legal"] as const)
      expect(unrelated.areas[area].verdict).toBe(none.areas[area].verdict);
  });
});

describe("each analyst's area", () => {
  it("assesses only its own area and ignores evidence for a Requisito of another area", () => {
    const legal = assessArea(
      { tender, company: demoCompany, evidence, today },
      "legal",
    );

    expect(legal.area).toBe("legal");
    expect(legal.checks).toEqual(assess().areas.legal.checks);
    expect(legal.ignored).toEqual(["r2: de otra área", "r3: de otra área"]);
  });

  it("keeps a document that expires the day before the closing pending and one that expires on the closing day met", () => {
    const closingDay = withSchedule("2027-01-20T15:00:00-03:00");
    const expiring = (expiresOn: string) =>
      assessArea(
        {
          tender: closingDay,
          company: {
            ...demoCompany,
            legalDocuments: [{ id: "d1", name: "F30", expiresOn }],
          },
          evidence: [],
          today,
        },
        "legal",
      ).checks.find((check) => check.tender.path === "schedule.closing")
        ?.status;

    expect(expiring("2027-01-19")).toBe("pending");
    expect(expiring("2027-01-20")).toBe("met");
  });

  it("records the computed verdict and citations with the analyst's reason", () => {
    const technical = assessArea(
      { tender, company: demoCompany, evidence, today },
      "technical",
    );
    const part = viabilityPart(technical, "Cubre la región; falta confirmar.");

    expect(offerParts.technicalViability.safeParse(part).success).toBe(true);
    expect(part).toEqual({
      verdict: "viable-with-pending",
      reason: "Cubre la región; falta confirmar.",
      citations: assess().areas.technical.checks,
    });
  });
});

describe("the recommendation of a stored Oferta", () => {
  const part = (
    area: "economic" | "technical" | "legal",
    company = demoCompany,
  ) =>
    viabilityPart(
      assessArea({ tender, company, evidence, today }, area),
      "Motivo.",
    );

  it("is absent until the three areas are written", () => {
    expect(recommendationOf({})).toBeNull();
    expect(
      recommendationOf({
        economicViability: part("economic"),
        technicalViability: part("technical"),
      }),
    ).toBeNull();
  });

  it("comes from the three stored verdicts", () => {
    expect(
      recommendationOf({
        economicViability: part("economic"),
        technicalViability: part("technical"),
        legalViability: part("legal"),
      }),
    ).toBe("participate-with-pending");
    expect(
      recommendationOf({
        economicViability: part("economic"),
        technicalViability: part("technical", {
          ...demoCompany,
          regions: ["Región de Aysén"],
        }),
        legalViability: part("legal"),
      }),
    ).toBe("decline");
  });
});
