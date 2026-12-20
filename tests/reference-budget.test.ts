import { expect, it } from "vitest";
import { budgetReport } from "../src/tenders/reference-budget";
import { buildCosting, reviewYield } from "../src/tenders/yields";
import {
  assessPrices,
  pricingInputs,
  reviewPrice,
} from "../src/tenders/reference-prices";
import { demoTender } from "../src/tenders/demo";
import { item, removalFiles } from "./removal";

const other = { ...item, id: "otros", description: "Traslado", quantity: 1 };
const items = [item, other];
const available = 350000;
const previousTender = {
  ...demoTender.previousTender,
  estimatedAmount: 280000,
  awardedAmount: 250000,
};
const data = { items, budget: { available }, previousTender };
const author = { by: "buyer", on: "2026-12-19" };
const otherApu = {
  supplies: [
    {
      kind: "labor" as const,
      description: "Cuadrilla",
      unit: "día",
      yield: 1,
      price: {
        amount: 106800,
        source: { kind: "user" as const, correctedOn: author.on },
      },
    },
  ],
  overheadPct: 0,
  profitPct: 0,
};
async function setup() {
  const input = pricingInputs(removalFiles(), "123-1-LR25");
  const prices = await assessPrices(input, async () => []);
  const reviewed = reviewPrice(
    reviewPrice(prices, "ayudante", 48000, author),
    "camion",
    120000,
    author,
  );
  const study = { ...reviewed, budgetScope: items };
  const provisional = buildCosting(
    { ...data, costing: { apu: { otros: otherApu }, referenceBudget: 106800 } },
    study,
  );
  const corrected = buildCosting(
    { ...data, costing: provisional },
    reviewYield(study, "camion", 0.12, author),
  );
  return { provisional, corrected };
}
it("derives only potential savings and keeps award drift independent", async () => {
  const { provisional, corrected } = await setup();
  expect(budgetReport(data, provisional)).toMatchObject({
    total: 300000,
    available,
    savings: 50000,
    provisional: true,
    history: {
      estimated: { previous: 280000, amount: 20000 },
      awarded: { previous: 250000, amount: 50000 },
      warning: null,
    },
  });
  expect(budgetReport(data, corrected)).toMatchObject({
    total: 327600,
    available,
    savings: 22400,
    provisional: false,
    history: { warning: expect.stringContaining("20%") },
  });
  expect(data.budget.available).toBe(350000);
});
it.each([327600, 327599])(
  "omits savings at an available budget of %i",
  async (ceiling) => {
    const { corrected } = await setup();
    const budget = { available: ceiling };
    expect(budgetReport({ ...data, budget }, corrected).savings).toBeNull();
    expect(budget.available).toBe(ceiling);
  },
);
it("recomputes a known subtotal and suppresses comparisons with missing amounts or changed scope", async () => {
  const { corrected } = await setup();
  const partial = { ...corrected, apu: { retiro: corrected.apu.retiro } };
  expect(budgetReport(data, partial)).toMatchObject({
    total: null,
    subtotal: 220800,
    savings: null,
    history: null,
  });
  expect(
    budgetReport(
      { ...data, items: [item, { ...other, description: "Otro servicio" }] },
      corrected,
    ).savings,
  ).toBeNull();
  expect(
    budgetReport(
      { ...data, items: [{ ...item, quantity: 9 }, other] },
      corrected,
    ).savings,
  ).toBeNull();
  expect(
    budgetReport({ ...data, budget: undefined }, corrected).savings,
  ).toBeNull();
});

it("labels provisional savings and never shows them beside a partial sum", async () => {
  const { budgetSummary } = await import("../src/profile/kai/budget-summary");
  const { provisional } = await setup();
  const summary = budgetSummary(budgetReport(data, provisional)).join("\n");
  expect(summary).toContain("Ahorro potencial provisional · $50.000");
  expect(summary).toContain("Adjudicación anterior $250.000");
  expect(
    budgetSummary(
      budgetReport(data, { ...provisional, apu: { otros: otherApu } }),
    ),
  ).toEqual(["Subtotal conocido $106.800. Faltan importes."]);
});
