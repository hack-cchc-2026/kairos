import { describe, expect, it } from "vitest";
import { demoCompany } from "../src/offers/demo-company";
import { machineryContrast, machineryRequest } from "../src/offers/machinery";

// B4: the person states how many machines the tender asks for. Bob compares
// it with the machinery the Ficha declares, privately and without a verdict:
// the published Requisito stays pending (ADR 0021, 0060).
const oneExcavator = {
  ...demoCompany,
  machinery: [{ id: "m1", equipment: "Excavadora", quantity: 1, owned: true }],
};

describe("contrasting required and declared machinery", () => {
  it("shows one excavator declared against two required, a difference of one", () => {
    expect(
      machineryContrast(oneExcavator, {
        quantity: 2,
        equipment: "excavadoras",
      }),
    ).toEqual({
      required: 2,
      declared: 1,
      difference: -1,
      facts: [{ path: "machinery.m1", quote: "Excavadora: 1, propia" }],
    });
  });

  it("counts every declared machine of that kind, owned or leased, with accents or case", () => {
    expect(
      machineryContrast(demoCompany, {
        quantity: 4,
        equipment: "CAMIÓN TOLVA",
      }),
    ).toMatchObject({ required: 4, declared: 3, difference: -1 });
  });

  it("declares none, citing nothing, when the Ficha has no such machine", () => {
    expect(
      machineryContrast(oneExcavator, { quantity: 1, equipment: "grúa" }),
    ).toEqual({ required: 1, declared: 0, difference: -1, facts: [] });
  });
});

describe("reading the person's request", () => {
  it("takes the quantity and the machine the person states", () => {
    expect(
      machineryRequest(
        "Compara la maquinaria: la licitación pide 2 excavadoras.",
      ),
    ).toEqual({ quantity: 2, equipment: "excavadoras" });
  });

  it("ignores another message and a quantity that is not a positive whole number", () => {
    expect(machineryRequest("Prepara el borrador")).toBeUndefined();
    expect(
      machineryRequest(
        "Compara la maquinaria: la licitación pide 0 excavadoras",
      ),
    ).toBeNull();
  });
});
