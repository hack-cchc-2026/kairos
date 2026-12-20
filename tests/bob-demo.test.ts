import { describe, expect, it } from "vitest";
import {
  areaReason,
  identityPathOf,
  sectionText,
  statedYield,
} from "../src/profile/bob/demo";
import { demoCompany } from "../src/offers/demo-company";

describe("the yield the person states", () => {
  it("reads hours of equipment per unit, with a comma decimal", () => {
    expect(statedYield("Estimo 0,02 horas de camión por m2.")).toEqual({
      value: 0.02,
      equipment: "camión",
      unit: "m2",
    });
    expect(statedYield("0.5 h por m³")).toEqual({
      value: 0.5,
      equipment: null,
      unit: "m3",
    });
  });

  it("asks again without a positive yield", () => {
    expect(statedYield("Prepara el borrador.")).toBeNull();
    expect(statedYield("0 horas por m2")).toBeNull();
  });
});

describe("the Ficha fact an Anexo field asks for", () => {
  it("matches the label without accents or case", () => {
    expect(identityPathOf("Razón Social")).toBe("identity.legalName");
    expect(identityPathOf("RUT del oferente")).toBe("identity.rut");
    expect(identityPathOf("Representante legal")).toBe(
      "identity.legalRepresentative",
    );
    expect(identityPathOf("Teléfono de contacto")).toBe("identity.phone");
    expect(identityPathOf("Firma")).toBeNull();
  });
});

describe("the reason an analyst records", () => {
  const tender = { path: "schedule.closing", quote: "2027-01-15" };
  const f30 = { path: "documents.f30", quote: "F30, vence el 2027-01-10" };

  it("names every open check from the computed verdict", () => {
    expect(
      areaReason({
        verdict: "viable-with-pending",
        checks: [
          { status: "pending", tender, company: f30 },
          {
            status: "pending",
            tender: { path: "requirements.r2", quote: "Boleta de garantía" },
            company: null,
          },
        ],
      }),
    ).toBe(
      "Viable con pendientes: renueva F30, vence el 2027-01-10: vence antes del cierre; confirma «Boleta de garantía»: la Ficha no tiene un dato que lo respalde.",
    );
  });

  it("says so when every check is met", () => {
    expect(
      areaReason({
        verdict: "viable",
        checks: [{ status: "met", tender, company: f30 }],
      }),
    ).toBe("Viable: se cumple cada chequeo.");
  });
});

describe("a section from the Ficha", () => {
  it("stays empty without machinery or experience", () => {
    expect(sectionText({ ...demoCompany, machinery: [], experience: [] })).toBe(
      null,
    );
  });
});

it("leaves the legal representative's RUT for the person", () => {
  expect(identityPathOf("RUT del representante legal")).toBeNull();
});
