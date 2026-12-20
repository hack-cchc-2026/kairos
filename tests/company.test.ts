import { describe, expect, it } from "vitest";
import { companyFact, companyProfile, sameRegion } from "../src/offers/company";
import { demoCompany } from "../src/offers/demo-company";

describe("the Ficha de empresa", () => {
  it("accepts the demo company", () => {
    expect(companyProfile.safeParse(demoCompany).success).toBe(true);
  });

  it("refuses a range whose minimum exceeds its maximum", () => {
    const result = companyProfile.safeParse({
      amountRange: { min: 10, max: 5 },
    });

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["amountRange"],
    ]);
  });

  it("refuses a field outside the Ficha", () => {
    expect(
      companyProfile.safeParse({ ...demoCompany, rating: 5 }).success,
    ).toBe(false);
  });

  it("declares unit costs the company pays, each with its kind and unit", () => {
    const cost = {
      id: "k1",
      kind: "labor" as const,
      description: "Jornal de operario",
      unit: "día",
      amount: 45000,
    };

    expect(companyProfile.safeParse({ costs: [cost] }).success).toBe(true);
    expect(
      companyProfile.safeParse({ costs: [{ ...cost, amount: -1 }] }).success,
    ).toBe(false);
    expect(
      companyProfile.safeParse({ costs: [{ ...cost, kind: "tax" }] }).success,
    ).toBe(false);
    expect(companyFact({ costs: [cost] }, "costs.k1")).toEqual({
      path: "costs.k1",
      quote: "Jornal de operario: CLP 45.000 por día",
    });
  });

  it("refuses a repeated id in a list", () => {
    const [first] = demoCompany.machinery;

    expect(
      companyProfile.safeParse({ machinery: [first, first] }).success,
    ).toBe(false);
  });
});

describe("a fact of the Ficha de empresa", () => {
  const [work] = demoCompany.experience;
  const [machine] = demoCompany.machinery;
  const [document] = demoCompany.legalDocuments;

  it("quotes each kind of fact by its path", () => {
    expect(companyFact(demoCompany, "amountRange")).toEqual({
      path: "amountRange",
      quote: "Entre CLP 80.000.000 y CLP 600.000.000",
    });
    expect(companyFact(demoCompany, "regions")?.quote).toBe(
      "Región Metropolitana, Región de Valparaíso",
    );
    expect(companyFact(demoCompany, "experience." + work.id)?.quote).toBe(
      `${work.service} para ${work.client}, CLP 145.000.000, terminado el ${work.finishedOn}`,
    );
    expect(companyFact(demoCompany, "machinery." + machine.id)?.quote).toBe(
      `${machine.equipment}: ${machine.quantity}, propia`,
    );
    expect(
      companyFact(demoCompany, "legalDocuments." + document.id)?.quote,
    ).toBe(`${document.name}, vence el ${document.expiresOn}`);
    expect(companyFact(demoCompany, "identity.rut")?.quote).toBe(
      demoCompany.identity.rut,
    );
  });

  it("finds no fact at a path the Ficha does not hold", () => {
    for (const path of [
      "experience.missing",
      "identity.email",
      "experience",
      "toString",
      "regions.0",
    ])
      expect(companyFact(demoCompany, path)).toBeNull();

    expect(companyFact({}, "amountRange")).toBeNull();
    expect(companyFact({ regions: [] }, "regions")).toBeNull();
  });
});

describe("a region of Chile", () => {
  it("is the same under its long name, its short name, accents and case", () => {
    for (const [a, b] of [
      ["Región Metropolitana de Santiago", "Región Metropolitana"],
      ["region metropolitana", "Metropolitana"],
      ["Región del Libertador General Bernardo O'Higgins", "O'Higgins"],
      ["Región de Aysén del General Carlos Ibáñez del Campo", "Aysén"],
      ["Región de la Araucanía", "Araucanía"],
      ["Región del Biobío", "Bío Bío"],
      ["Región de Magallanes y de la Antártica Chilena", "Magallanes"],
      ["VALPARAÍSO", "Región de Valparaíso"],
    ])
      expect(sameRegion(a, b)).toBe(true);
  });

  it("differs from another region", () => {
    expect(sameRegion("Región de Los Ríos", "Región de Los Lagos")).toBe(false);
    expect(sameRegion("Región Metropolitana", "Región de Aysén")).toBe(false);
  });
});
