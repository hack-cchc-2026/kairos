import { describe, expect, it } from "vitest";
import { publicTender } from "../src/tenders/rules";
import { applyOfferWrite, submitIssues } from "../src/offers/rules";
import {
  apuPrice,
  calibration,
  economicLines,
  economicTotal,
  forecastConsumption,
} from "../src/offers/pricing";
import { lineTotal } from "../src/tenders/apu";
import { priced, structures } from "./complete-offer";
import { amountTender } from "./amount-annexes";

const tender = publicTender(amountTender);
const pending = { pending: { role: "bidder" as const, reason: "Confirmalo." } };
const source = { kind: "user", correctedOn: "2026-12-19" } as const;
const wage: {
  id: string;
  kind: "labor" | "equipment";
  description: string;
  unit: string;
  yield: number;
} = {
  id: "s1",
  kind: "labor",
  description: "Jornal",
  unit: "día",
  yield: 0.01,
};
const wagePrice = (amount: number) => ({
  unitPrice: pending,
  prices: { s1: { kind: "labor" as const, unit: "día", amount, source } },
  overheadPct: 15,
  profitPct: 10,
});

describe("the oferta económica", () => {
  it("totals unit price times quantity over the published Partidas", () => {
    const lines = economicLines(tender, {
      economic: {
        p1: { unitPrice: 1000 },
        p2: { unitPrice: 2500 },
        p3: { unitPrice: 800 },
        p4: { unitPrice: 15000 },
      },
    });

    expect(lines.map((line) => [line.id, line.total])).toEqual([
      ["p1", 85000000],
      ["p2", 8000000],
      ["p3", 33600000],
      ["p4", 1800000],
    ]);
    expect(economicTotal(lines)).toBe(128400000);
  });

  it("proposes the APU price while the person has not confirmed it", () => {
    const [first] = economicLines(tender, {
      apu: { p1: { supplies: [wage] } },
      economic: { p1: wagePrice(40000) },
    });

    expect(first).toMatchObject({
      apuPrice: 500,
      unitPrice: 500,
      confirmed: false,
      total: 42500000,
    });
  });

  it("drops an Insumo's price once its kind or unit changes in the structure", () => {
    const priceWith = (supply: typeof wage) =>
      economicLines(tender, {
        apu: { p1: { supplies: [supply] } },
        economic: { p1: wagePrice(40000) },
      })[0].apuPrice;

    expect(priceWith(wage)).toBe(500);
    expect(priceWith({ ...wage, unit: " Día " })).toBe(500);
    expect(priceWith({ ...wage, yield: 0.02 })).toBe(1000);
    expect(priceWith({ ...wage, unit: "hora" })).toBeNull();
    expect(priceWith({ ...wage, kind: "equipment" })).toBeNull();
    expect(priceWith({ ...wage, id: "s2" })).toBeNull();
  });

  it("leaves the APU price uncomputed without the structure, a price, the gastos generales or the utilidad", () => {
    const priceOf = (data: Parameters<typeof economicLines>[1]) =>
      economicLines(tender, data)[0].apuPrice;
    const { overheadPct, ...withoutOverhead } = wagePrice(40000);

    // The fixture must hold gastos generales for their absence to matter.
    expect(overheadPct).toBe(15);

    expect(priceOf({ economic: { p1: wagePrice(40000) } })).toBeNull();
    expect(
      priceOf({
        apu: { p1: { supplies: [wage] } },
        economic: { p1: { unitPrice: pending } },
      }),
    ).toBeNull();
    expect(
      priceOf({
        apu: { p1: { supplies: [wage] } },
        economic: { p1: withoutOverhead },
      }),
    ).toBeNull();
    expect(
      priceOf({
        apu: { p1: { supplies: [wage] } },
        economic: {
          p1: { ...wagePrice(40000), prices: { s1: pending } },
        },
      }),
    ).toBeNull();
  });

  it("has no total while a Partida has no price", () => {
    expect(
      economicTotal(
        economicLines(tender, { economic: { p1: { unitPrice: 1 } } }),
      ),
    ).toBe(null);
  });

  it("refuses a Partida the tender does not publish", () => {
    expect(() =>
      applyOfferWrite(
        { status: "draft", data: {} },
        tender,
        "financial-analyst",
        {
          part: "economic",
          value: { p1: { unitPrice: 1 }, p9: { unitPrice: 1 } },
        },
      ),
    ).toThrow("La oferta no respeta el formato publicado.");
  });

  it("blocks sending while a published Partida has no price", () => {
    expect(
      submitIssues({ economic: { p1: { unitPrice: 1 } } }, tender).map(
        (issue) => issue.path,
      ),
    ).toEqual(expect.arrayContaining(["economic.p2", "economic.p3"]));
  });

  it("blocks sending while a priced Partida has no APU behind its price", () => {
    const economic = Object.fromEntries(
      tender.items.map((item) => [item.id, priced(1000)]),
    );
    const { p2, ...apu } = structures(tender);

    // p2 had an APU, so dropping it leaves a priced Partida without one.
    expect(p2?.supplies.length).toBeGreaterThan(0);

    expect(
      submitIssues({ apu, economic }, tender).filter(
        (issue) =>
          issue.path.startsWith("economic") || issue.path.startsWith("apu"),
      ),
    ).toEqual([
      {
        path: "apu.p2",
        message: "Falta el APU de esta Partida: pídele a Bob que lo prepare.",
      },
    ]);
  });

  it("blocks sending while the Anexo's total differs from the oferta económica", () => {
    const economic = Object.fromEntries(
      tender.items.map((item) => [item.id, { unitPrice: 1000 }]),
    );
    const total = economicTotal(economicLines(tender, { economic }))!;
    const issues = (amount: number) =>
      submitIssues(
        { economic, annexes: { "anexo-3": { "monto-total": amount } } },
        tender,
      ).filter((issue) => issue.path === "annexes.anexo-3.monto-total");

    expect(issues(total + 1)).toEqual([
      {
        path: "annexes.anexo-3.monto-total",
        message:
          "No coincide con el total de la oferta económica: CLP 130.320.000.",
      },
    ]);
    expect(issues(total)).toEqual([]);
  });
});

describe("calibrating the total against the Presupuesto disponible", () => {
  it("prices one meter from its yield, rate, gastos generales and utilidad", () => {
    const truck = {
      ...wage,
      kind: "equipment" as const,
      unit: "hora",
      yield: 0.2,
    };
    const unitPrice = apuPrice(
      { supplies: [truck] },
      {
        unitPrice: pending,
        prices: {
          s1: { kind: "equipment", unit: "hora", amount: 5000, source },
        },
        overheadPct: 15,
        profitPct: 10,
      },
    );

    expect(unitPrice).toBe(1250);
    expect(lineTotal(1250, 10)).toBe(12500);
  });

  it("warns at the budget's edges, not on them", () => {
    expect(calibration(12000, 12000)).toEqual([]);
    expect(calibration(6000, 12000)).toEqual([]);
    expect(calibration(12001, 12000)).toEqual([
      "El total supera el Presupuesto disponible (CLP 12.000) en CLP 1.",
    ]);
    expect(calibration(5999, 12000)).toHaveLength(1);
  });

  it("warns when it exceeds the budget or falls under half of it", () => {
    expect(calibration(500000000, 480000000)).toEqual([
      "El total supera el Presupuesto disponible (CLP 480.000.000) en CLP 20.000.000.",
    ]);
    expect(calibration(200000000, 480000000)).toEqual([
      "El total queda bajo la mitad del Presupuesto disponible (CLP 480.000.000). Revisá que la oferta no resulte temeraria.",
    ]);
    expect(calibration(300000000, 480000000)).toEqual([]);
    expect(calibration(300000000, pending)).toEqual([]);
  });
});

// B10: the bidder's own cubicación. Técnica's yield per unit of the Partida
// times the quantity the buyer published, without touching that quantity.
describe("the consumption the bidder forecasts", () => {
  const structure = {
    supplies: [
      {
        id: "s1",
        kind: "equipment" as const,
        description: "Hora de excavadora",
        unit: "h",
        yield: 0.2,
      },
    ],
  };

  it("multiplies the yield by the published quantity in the Insumo's unit", () => {
    expect(forecastConsumption(structure, 750.9)).toEqual([
      {
        id: "s1",
        description: "Hora de excavadora",
        unit: "h",
        amount: 150.18,
        load: null,
        cost: null,
      },
    ]);
  });

  it("forecasts nothing while the published quantity is pending", () => {
    expect(
      forecastConsumption(structure, {
        pending: { role: "procurement", reason: "Sin cantidad." },
      }),
    ).toEqual([]);
  });

  it("needs no price: an Insumo without one still has its consumption", () => {
    const lines = economicLines(
      {
        ...tender,
        items: [{ ...tender.items[0], unit: "m", quantity: 750.9 }],
      },
      { apu: { [tender.items[0].id]: structure } },
    );

    expect(lines[0].unitPrice).toBeNull();
    expect(lines[0].quantity).toBe(750.9);
    expect(forecastConsumption(structure, lines[0].quantity)[0].amount).toBe(
      150.18,
    );
  });
});

// C2: the bidder's trips carry a load, so the forecast also reads the volume
// moved and the direct cost of the trips, never the published metres.
describe("the trips the bidder forecasts", () => {
  const trips = (count: number) => ({
    supplies: [
      {
        id: "viaje",
        kind: "equipment" as const,
        description: "Viaje de camión tolva",
        unit: "viaje",
        yield: count / 750.9,
        load: { amount: 10, unit: "m³" },
      },
    ],
  });
  const priced = {
    unitPrice: {
      pending: { role: "bidder" as const, reason: "Sin confirmar." },
    },
    prices: {
      viaje: {
        kind: "equipment" as const,
        unit: "viaje",
        amount: 50000,
        source: { kind: "user" as const, correctedOn: "2026-12-19" },
      },
    },
  };

  it("moves from 300 to 360 m³ and from $1.500.000 to $1.800.000 for 30 and 36 trips", () => {
    expect(forecastConsumption(trips(30), 750.9, priced)).toEqual([
      {
        id: "viaje",
        description: "Viaje de camión tolva",
        unit: "viaje",
        amount: 30,
        load: { amount: 300, unit: "m³" },
        cost: 1500000,
      },
    ]);
    expect(forecastConsumption(trips(36), 750.9, priced)[0]).toMatchObject({
      amount: 36,
      load: { amount: 360, unit: "m³" },
      cost: 1800000,
    });
  });

  it("keeps the trips and volume without a price, and has no cost", () => {
    expect(forecastConsumption(trips(30), 750.9)[0]).toMatchObject({
      amount: 30,
      load: { amount: 300, unit: "m³" },
      cost: null,
    });
  });

  it("stores the load in the APU structure Técnica writes", () => {
    expect(
      applyOfferWrite(
        { status: "draft", data: {} },
        { ...tender, items: [{ ...tender.items[0], quantity: 750.9 }] },
        "technical-analyst",
        { part: "apu", value: { [tender.items[0].id]: trips(30) } },
      ).apu?.[tender.items[0].id].supplies[0].load,
    ).toEqual({ amount: 10, unit: "m³" });
  });
});
