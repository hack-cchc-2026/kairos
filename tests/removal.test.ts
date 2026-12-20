import { expect, it } from "vitest";
import {
  assessPrices,
  pricingInputs,
  reviewPrice,
} from "../src/tenders/reference-prices";
import { buildCosting, reviewYield } from "../src/tenders/yields";
import { publishIssues, publicTender } from "../src/tenders/rules";
import { demoTender } from "../src/tenders/demo";
import { item, removalFiles } from "./removal";

const author = { by: "buyer", on: "2026-12-19" };
const quote = (description?: string, price?: boolean) =>
  assessPrices(
    pricingInputs(removalFiles(description, price), "123-1-LR25"),
    async () => [],
  );
it("uses a comparable yield and blocks publication until the buyer reviews it", async () => {
  const prices = await quote();
  const reviewed = reviewPrice(
    reviewPrice(prices, "ayudante", 48000, author),
    "camion",
    120000,
    author,
  );
  const costing = buildCosting({ items: [item] }, reviewed);
  expect(costing.referenceBudget).toBe(193200);
  expect(costing.apu.retiro).toMatchObject({
    overheadPct: 10,
    profitPct: 5,
    supplies: [{ yield: 0.1 }, { yield: 0.1 }],
  });
  expect(
    publishIssues({ ...demoTender, costing }, new Date()).some((issue) =>
      issue.path.includes("yieldReview"),
    ),
  ).toBe(true);
  expect(publicTender({ ...demoTender, costing })).not.toHaveProperty(
    "costing",
  );
  const corrected = reviewYield(reviewed, "camion", 0.12, author);
  const after = buildCosting({ items: [item], costing }, corrected);
  expect(after.referenceBudget).toBe(220800);
  expect(after.study?.lines[1]).toMatchObject({
    yieldReview: { ...author, value: 0.12 },
    included: [{ source: { file: "A.txt" } }],
  });
  expect(
    publishIssues({ ...demoTender, costing: after }, new Date()).some((issue) =>
      issue.path.includes("yieldReview"),
    ),
  ).toBe(false);
});
it("omits an incomplete APU until the buyer supplies missing consumption", async () => {
  const prices = await quote("Excavación");
  const result = buildCosting({ items: [item] }, prices);
  expect(result.apu.retiro).toBeUndefined();
  expect(result.referenceBudget).toHaveProperty("pending");
  expect(
    buildCosting({ items: [item] }, reviewYield(prices, "camion", 0.12, author))
      .referenceBudget,
  ).toBe(220800);
});
it("keeps consumption when only the tariff is missing", async () => {
  const prices = await quote(item.description, false);
  const result = buildCosting({ items: [item] }, prices);
  expect(result.apu.retiro.supplies[0]).toMatchObject({
    yield: 0.1,
    price: { pending: { role: "procurement" } },
  });
  expect(result.referenceBudget).toHaveProperty("pending");
  expect(
    buildCosting(
      { items: [item] },
      reviewPrice(prices, "ayudante", 48000, author),
    ).referenceBudget,
  ).toBe(193200);
});

it("retains a reviewed yield on replay even while price review is pending", async () => {
  const study = reviewYield(await quote(), "camion", 0.12, author);
  const next = await assessPrices(
    pricingInputs(removalFiles(), "123-1-LR25"),
    async () => [],
    study,
  );
  expect(next.lines[1]).toEqual(study.lines[1]);
  expect(() => reviewYield(next, "otro", 0.12, author)).toThrow();
  expect(() =>
    buildCosting({ items: [{ ...item, unit: "kg" }] }, next),
  ).toThrow();
});
