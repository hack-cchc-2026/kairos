import { describe, expect, it } from "vitest";
import { apuUnitPrice, lineTotal } from "../src/tenders/apu";

const source = { kind: "user", correctedOn: "2026-12-19" } as const;
const supply = (yieldPerUnit: number, amount: number) => ({
  kind: "material" as const,
  description: "Insumo",
  unit: "un",
  yield: yieldPerUnit,
  price: { amount, source },
});

describe("the unit price of an APU", () => {
  it("adds yield times price, then gastos generales and utilidad", () => {
    expect(
      apuUnitPrice({
        supplies: [supply(0.02, 25000), supply(0.5, 1200)],
        overheadPct: 15,
        profitPct: 10,
      }),
    ).toBe(1375);
  });

  it("rounds half up to whole pesos with exact decimals", () => {
    const apu = (yieldPerUnit: number, amount: number, overheadPct = 0) => ({
      supplies: [supply(yieldPerUnit, amount)],
      overheadPct,
      profitPct: 0,
    });

    expect(apuUnitPrice(apu(1.005, 100))).toBe(101);
    expect(apuUnitPrice(apu(0.1, 4))).toBe(0);
    expect(apuUnitPrice(apu(1, 10, 12.5))).toBe(11);
    expect(apuUnitPrice(apu(1e-7, 1e7))).toBe(1);
  });

  it("has no price while a supply has none", () => {
    expect(
      apuUnitPrice({
        supplies: [
          supply(1, 1000),
          {
            ...supply(1, 0),
            price: { pending: { role: "bidder", reason: "Sin precio." } },
          },
        ],
        overheadPct: 0,
        profitPct: 0,
      }),
    ).toBeNull();
  });
});

describe("the total of a Partida", () => {
  it("is the unit price times the quantity, rounded half up", () => {
    expect(lineTotal(1375, 85000)).toBe(116875000);
    expect(lineTotal(3, 12.5)).toBe(38);
    expect(lineTotal(3, 0.1)).toBe(0);
  });
});
