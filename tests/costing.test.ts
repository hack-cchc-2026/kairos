import { describe, expect, it } from "vitest";
import {
  compareWithPrevious,
  correctPrice,
  costingOf,
  itemCosts,
  priceCorrection,
  priceFromSearch,
} from "../src/tenders/costing";
import { demoTender } from "../src/tenders/demo";
import {
  money,
  orPending,
  tenderWrite,
  type TenderDocument,
} from "../src/tenders/schema";

type Costing = NonNullable<TenderDocument["costing"]>;
type Apu = Costing["apu"][string];

const source = { kind: "user", correctedOn: "2026-12-18" } as const;

const labor = (yieldPerUnit: number, amount: number) => ({
  kind: "labor" as const,
  description: "Cuadrilla",
  unit: "hh",
  yield: yieldPerUnit,
  price: { amount, source },
});

const apuOf = (supplies: Apu["supplies"], overheadPct = 0, profitPct = 0) => ({
  supplies,
  overheadPct,
  profitPct,
});

const item = (id: string, quantity: number) => ({
  id,
  description: "Partida " + id,
  unit: "m2",
  quantity,
});

const demoPartial = {
  p1: demoTender.costing.apu.p1,
  p2: demoTender.costing.apu.p2,
};

describe("costing each Partida from its APU", () => {
  it("prices the demo Partidas that have an APU and leaves the rest pending", () => {
    expect(itemCosts(demoTender.items, demoPartial)).toEqual([
      { id: "p1", unitPrice: 2500, total: 212500000 },
      { id: "p2", unitPrice: 18000, total: 57600000 },
      {
        id: "p3",
        unitPrice: {
          pending: { role: "procurement", reason: "La Partida no tiene APU." },
        },
        total: {
          pending: { role: "procurement", reason: "La Partida no tiene APU." },
        },
      },
      {
        id: "p4",
        unitPrice: {
          pending: { role: "procurement", reason: "La Partida no tiene APU." },
        },
        total: {
          pending: { role: "procurement", reason: "La Partida no tiene APU." },
        },
      },
    ]);
  });

  it("adds the item totals into the demo's Presupuesto referencial", () => {
    const costing = costingOf(demoTender.items, demoTender.costing.apu);

    expect(costing).toEqual({
      apu: demoTender.costing.apu,
      referenceBudget: 212500000 + 57600000 + 134400000 + 55500000,
    });
    expect(costing.referenceBudget).toBe(demoTender.costing.referenceBudget);
  });

  it("keeps the Presupuesto referencial pending while a Partida has no total", () => {
    expect(costingOf(demoTender.items, demoPartial).referenceBudget).toEqual({
      pending: {
        role: "procurement",
        reason: "Faltan los totales de las Partidas p3, p4.",
      },
    });
  });

  it("applies overhead and profit as percentages of the direct cost", () => {
    const [cost] = itemCosts([item("p1", 1)], {
      p1: apuOf([labor(1, 1000)], 12.5, 7.5),
    });

    expect(cost.unitPrice).toBe(1200);
  });

  it("rounds the unit price half up to the peso with exact decimals", () => {
    const [cost] = itemCosts([item("p1", 1)], {
      p1: apuOf([labor(0.145, 100)]),
    });

    expect(cost.unitPrice).toBe(15);
  });

  it("rounds a price just below the half down", () => {
    const [cost] = itemCosts([item("p1", 1)], {
      p1: apuOf([labor(0.1449, 100)]),
    });

    expect(cost.unitPrice).toBe(14);
  });

  it("multiplies the rounded unit price by the quantity and rounds the total half up", () => {
    const [cost] = itemCosts([item("p1", 2.5)], {
      p1: apuOf([labor(0.145, 100)]),
    });

    expect(cost).toEqual({ id: "p1", unitPrice: 15, total: 38 });
  });

  it("keeps every decimal of a yield the schema accepts", () => {
    const [cost] = itemCosts([item("p1", 1)], {
      p1: apuOf([labor(0.00000049, 10000000)]),
    });

    expect(cost.unitPrice).toBe(5);
  });

  it("keeps every decimal of a quantity the schema accepts", () => {
    const [cost] = itemCosts([item("p1", 0.00000049)], {
      p1: apuOf([labor(1, 10000000)]),
    });

    expect(cost.total).toBe(5);
  });

  it("keeps every decimal of overhead and profit", () => {
    const [cost] = itemCosts([item("p1", 1)], {
      p1: apuOf([labor(1, 1000000000)], 0.00000025, 0.00000025),
    });

    expect(cost.unitPrice).toBe(1000000005);
  });

  describe("beyond the largest amount a number holds exactly", () => {
    const tooLarge = {
      pending: {
        role: "procurement",
        reason:
          "El monto supera el máximo que se puede registrar en CLP. Revisa cantidades y precios.",
      },
    };

    it("leaves the unit price pending", () => {
      expect(
        itemCosts([item("p1", 1)], { p1: apuOf([labor(3, 4000000000000001)]) }),
      ).toEqual([{ id: "p1", unitPrice: tooLarge, total: tooLarge }]);
    });

    it("leaves the item total pending", () => {
      expect(
        itemCosts([item("p1", 3)], { p1: apuOf([labor(1, 4000000000000001)]) }),
      ).toEqual([{ id: "p1", unitPrice: 4000000000000001, total: tooLarge }]);
    });

    it("leaves the Presupuesto referencial pending in a costing part it can write", () => {
      const costing = costingOf([item("p1", 1), item("p2", 1)], {
        p1: apuOf([labor(1, 5000000000000000)]),
        p2: apuOf([labor(1, 5000000000000000)]),
      });

      expect(costing.referenceBudget).toEqual(tooLarge);
      expect(
        tenderWrite.safeParse({ part: "costing", value: costing }).success,
      ).toBe(true);
    });
  });

  it("names the supplies whose price is pending", () => {
    const pendingPrice = {
      pending: { role: "procurement" as const, reason: "Sin cotización." },
    };
    const apu = {
      p1: apuOf([
        labor(1, 1000),
        { ...labor(1, 0), description: "Retroexcavadora", price: pendingPrice },
        { ...labor(1, 0), description: "Sacos", price: pendingPrice },
      ]),
    };
    const missing = {
      pending: {
        role: "procurement",
        reason: "Falta el precio de: Retroexcavadora, Sacos.",
      },
    };

    expect(itemCosts([item("p1", 10)], apu)).toEqual([
      { id: "p1", unitPrice: missing, total: missing },
    ]);
    expect(costingOf([item("p1", 10)], apu).referenceBudget).toEqual({
      pending: {
        role: "procurement",
        reason: "Faltan los totales de las Partidas p1.",
      },
    });
  });

  it("keeps a pending quantity as the total of its Partida", () => {
    const quantity = {
      pending: { role: "requester" as const, reason: "Falta la superficie." },
    };

    expect(
      itemCosts([{ ...item("p1", 1), quantity }], {
        p1: apuOf([labor(1, 1000)]),
      }),
    ).toEqual([{ id: "p1", unitPrice: 1000, total: quantity }]);
  });

  it("passes on any Pendiente it is given, whatever the length of its reason", () => {
    const quantity = {
      pending: { role: "requester" as const, reason: "x".repeat(600) },
    };

    expect(
      itemCosts([{ ...item("p1", 1), quantity }], {
        p1: apuOf([labor(1, 1000)]),
      }),
    ).toEqual([{ id: "p1", unitPrice: 1000, total: quantity }]);
  });

  it("leaves the Presupuesto referencial pending without Partidas", () => {
    expect(costingOf([], {}).referenceBudget).toEqual({
      pending: {
        role: "procurement",
        reason: "La Licitación no tiene Partidas.",
      },
    });
  });
});

describe("correcting a supply price", () => {
  const costing = costingOf(demoTender.items, demoTender.costing.apu);

  it("stores the person's price with its date and recalculates the totals", () => {
    const corrected = correctPrice(demoTender.items, costing, {
      itemId: "p1",
      supply: 0,
      amount: 7000,
      correctedOn: "2026-12-19",
    });

    expect(corrected?.apu.p1.supplies[0].price).toEqual({
      amount: 7000,
      source: { kind: "user", correctedOn: "2026-12-19" },
    });
    expect(itemCosts(demoTender.items, corrected?.apu ?? {})[0]).toEqual({
      id: "p1",
      unitPrice: 2688,
      total: 228480000,
    });
    expect(corrected?.referenceBudget).toBe(
      228480000 + 57600000 + 134400000 + 55500000,
    );
  });

  it("leaves the other supplies and Partidas untouched", () => {
    const corrected = correctPrice(demoTender.items, costing, {
      itemId: "p1",
      supply: 0,
      amount: 7000,
      correctedOn: "2026-12-19",
    });

    expect(corrected?.apu.p1.supplies[1]).toEqual(costing.apu.p1.supplies[1]);
    expect(corrected?.apu.p2).toEqual(costing.apu.p2);
  });

  it("resolves a pending price", () => {
    const apu = {
      p1: apuOf([
        {
          ...labor(1, 0),
          price: {
            pending: { role: "procurement" as const, reason: "Sin precio." },
          },
        },
      ]),
    };
    const corrected = correctPrice(
      [item("p1", 10)],
      costingOf([item("p1", 10)], apu),
      { itemId: "p1", supply: 0, amount: 1000, correctedOn: "2026-12-19" },
    );

    expect(corrected?.referenceBudget).toBe(10000);
  });

  it.each([
    ["p9", 0],
    ["p1", 5],
  ])("finds no supply %s #%i to correct", (itemId, supply) => {
    expect(
      correctPrice(demoTender.items, costing, {
        itemId,
        supply,
        amount: 1000,
        correctedOn: "2026-12-19",
      }),
    ).toBeUndefined();
  });

  it("parses a correction with an integer amount in CLP and a date", () => {
    expect(
      priceCorrection
        .safeParse({
          itemId: "p1",
          supply: 0,
          amount: 1000.5,
          correctedOn: "19-12-2026",
        })
        .error?.issues.map((issue) => issue.path.join(".")),
    ).toEqual(["amount", "correctedOn"]);
  });
});

describe("comparing with the Licitación anterior", () => {
  const previous = demoTender.previousTender;
  const withAmounts = (estimatedAmount: number, awardedAmount: number) => ({
    ...previous,
    estimatedAmount,
    awardedAmount,
  });

  it("shows the demo differences against the prior estimate and award", () => {
    expect(
      compareWithPrevious(previous, demoTender.costing.referenceBudget),
    ).toEqual({
      estimated: { previous: 500000000, amount: -40000000, percent: -8 },
      awarded: { previous: 234892700, amount: 225107300, percent: 95.8 },
      unitAmounts: 2301000,
      warning:
        "El Presupuesto referencial queda 95,8% sobre el monto adjudicado en 2345-96-LR26, más del 20% de diferencia. Revisa cantidades y precios.",
    });
  });

  it.each([
    [1200000, null],
    [800000, null],
    [
      1201000,
      "El Presupuesto referencial queda 20,1% sobre el monto adjudicado en 2345-96-LR26, más del 20% de diferencia. Revisa cantidades y precios.",
    ],
    [
      799000,
      "El Presupuesto referencial queda 20,1% bajo el monto adjudicado en 2345-96-LR26, más del 20% de diferencia. Revisa cantidades y precios.",
    ],
    [
      1200400,
      "El Presupuesto referencial queda más del 20% sobre el monto adjudicado en 2345-96-LR26. Revisa cantidades y precios.",
    ],
    [
      799600,
      "El Presupuesto referencial queda más del 20% bajo el monto adjudicado en 2345-96-LR26. Revisa cantidades y precios.",
    ],
  ])(
    "warns only beyond the drift from the award (budget %i)",
    (budget, warning) => {
      expect(
        compareWithPrevious(withAmounts(1000000, 1000000), budget).warning,
      ).toBe(warning);
    },
  );

  it("does not warn when the budget only moves away from the estimate", () => {
    expect(
      compareWithPrevious(withAmounts(2000000, 1000000), 1000000).warning,
    ).toBeNull();
  });

  it("keeps the differences pending while the Presupuesto referencial is", () => {
    const budget = {
      pending: { role: "procurement" as const, reason: "Faltan precios." },
    };

    expect(compareWithPrevious(previous, budget)).toEqual({
      estimated: budget,
      awarded: budget,
      unitAmounts: 2301000,
      warning: null,
    });
  });

  it("keeps a pending prior amount as its difference", () => {
    const awardedAmount = {
      pending: { role: "procurement" as const, reason: "Sin acta." },
    };
    const comparison = compareWithPrevious(
      { ...previous, awardedAmount },
      460000000,
    );

    expect(comparison.awarded).toEqual(awardedAmount);
    expect(comparison.estimated).toEqual({
      previous: 500000000,
      amount: -40000000,
      percent: -8,
    });
    expect(comparison.warning).toBeNull();
  });

  it("gives no relative difference against a zero amount", () => {
    expect(compareWithPrevious(withAmounts(0, 0), 1000).awarded).toEqual({
      previous: 0,
      amount: 1000,
      percent: null,
    });
  });
});

describe("pricing a supply from its search result", () => {
  const truck = "Camión tolva 10 m3";
  const quote = {
    amount: 38000,
    source: {
      kind: "web" as const,
      url: "https://proveedor.example/camion-tolva",
      retrievedOn: "2026-12-19",
    },
  };

  it("takes the price found with its URL and date", () => {
    expect(priceFromSearch(truck, { status: "found", price: quote })).toEqual(
      quote,
    );
  });

  it("leaves the price pending when the search finds nothing", () => {
    expect(priceFromSearch(truck, { status: "not-found" })).toEqual({
      pending: {
        role: "procurement",
        reason: "No se encontró un precio con fuente para Camión tolva 10 m3.",
      },
    });
  });

  it("leaves the price pending when the search could not run", () => {
    expect(priceFromSearch(truck, { status: "failed" })).toEqual({
      pending: {
        role: "procurement",
        reason:
          "No se pudo buscar un precio para Camión tolva 10 m3. Ingresa el precio con su fuente.",
      },
    });
  });
});

describe("keeping generated Pendientes within the tender schema", () => {
  const written = (costing: Costing) =>
    tenderWrite.safeParse({ part: "costing", value: costing }).success;
  const unpriced = (description: string) => ({
    ...labor(1, 0),
    description,
    price: {
      pending: { role: "procurement" as const, reason: "Sin cotización." },
    },
  });

  it("shortens the reason of a supply with a long description without splitting a character", () => {
    const [cost] = itemCosts([item("p1", 1)], {
      p1: apuOf([unpriced("😀".repeat(300))]),
    });

    expect(cost.unitPrice).toEqual({
      pending: {
        role: "procurement",
        reason: "Falta el precio de: " + "😀".repeat(239) + "…",
      },
    });
    expect(orPending(money).safeParse(cost.unitPrice).success).toBe(true);
  });

  it("writes a pending Presupuesto referencial that names nine long Partida ids", () => {
    const items = Array.from({ length: 9 }, (_, index) =>
      item("p" + String(index).repeat(63), 1),
    );

    expect(written(costingOf(items, {}))).toBe(true);
  });

  it("writes the pending price of a long description the search did not find", () => {
    const supply = unpriced("x".repeat(500));
    const price = priceFromSearch(supply.description, { status: "not-found" });

    expect(
      written(
        costingOf([item("p1", 1)], { p1: apuOf([{ ...supply, price }]) }),
      ),
    ).toBe(true);
  });
});
