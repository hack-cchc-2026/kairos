import { expect, it, vi } from "vitest";
import {
  assessPrices,
  pricingInputs,
  reviewPrice,
  type Lookup,
} from "../src/tenders/reference-prices";
import {
  plan,
  pricingFiles,
  fence,
  labor,
  offers,
  web,
} from "./reference-fixture";
import { findPending } from "../src/tenders/rules";

const inputs = pricingInputs(pricingFiles(), "123-1-LR25");
const author = { by: "buyer", on: "2026-12-19" };
it("uses all and only comparable authorized offers before the web", async () => {
  const lookup = vi.fn<Lookup>().mockResolvedValue(web);
  const result = await assessPrices(inputs, lookup);
  const [worker, concrete, rail] = result.lines;
  expect(worker).toMatchObject({
    mean: 45000,
    included: [{ amount: 42000 }, { amount: 44000 }, { amount: 49000 }],
    excluded: [{ quote: { amount: 39000 }, reason: "especificación" }],
  });
  expect(concrete).toMatchObject({
    mean: 95000,
    included: [
      { source: { bidder: "B", file: "B.pdf", page: 6, date: "2026-05-07" } },
    ],
  });
  expect(concrete.excluded.map((q) => q.reason)).toEqual([
    "alcance",
    "alcance",
    "alcance",
  ]);
  expect(lookup.mock.calls).toEqual([[fence.family]]);
  expect(rail).toMatchObject({ mean: 32000, included: web });
  expect(findPending(result)).toHaveLength(3);
});
it("keeps corrections and evidence when the web is down and new offers arrive", async () => {
  const first = await assessPrices(inputs, async () => web);
  const corrected = reviewPrice(first, "jornal", 48000, author);
  const confirmed = reviewPrice(corrected, "hormigon", 95000, author);
  const lookup = vi.fn<Lookup>();
  const next = await assessPrices(
    {
      ...inputs,
      quotes: [
        ...inputs.quotes,
        { ...inputs.quotes[0], ...fence, amount: 31000 },
      ],
    },
    lookup,
    confirmed,
  );
  expect(lookup).not.toHaveBeenCalled();
  expect(next.lines[0]).toEqual({
    ...first.lines[0],
    review: { ...author, value: 48000 },
  });
  expect(next.lines[1].review).toEqual({ ...author, value: 95000 });
  expect(next.lines[2].mean).toBe(31000);
  expect(() => reviewPrice(first, "otro", 100, author)).toThrow();
});
it("rejects a different process, unauthorized filenames and bidders, and missing evidence", async () => {
  const files = pricingFiles();
  expect(() => pricingInputs(files, "other")).toThrow();
  const denied = pricingInputs(
    [
      files[0],
      { ...files[1], name: "fake.pdf" },
      { ...files[2], pages: [JSON.stringify(offers("A"))] },
      {
        ...files[3],
        pages: [JSON.stringify({ ...offers("C"), process: "other" })],
      },
    ],
    "123-1-LR25",
  );
  expect(denied.quotes).toEqual([]);
  const result = await assessPrices(denied, async () => []);
  expect(result.lines.every((l) => l.mean === null)).toBe(true);
  expect(findPending(result)).toHaveLength(3);
});
it("excludes different units and conditions, rounds half up and does not overflow", async () => {
  const amount = Number.MAX_SAFE_INTEGER;
  const quotes = [
    { ...labor, amount },
    { ...labor, amount: amount - 1 },
    { ...labor, amount: 2, unit: "hora" },
    { ...labor, amount: 3, conditions: "noche" },
  ].map((q) => ({ ...inputs.quotes[0], ...q }));
  const { lines } = await assessPrices({ ...inputs, quotes }, async () => []);
  expect(lines[0].mean).toBe(amount);
  expect(lines[0].excluded.map((q) => q.reason)).toEqual([
    "unidad",
    "condiciones",
  ]);
});

it("fetches a configured catalog once with no private query or body and validates links", async () => {
  const { catalogLookup } = await import("../src/server/price-catalog");
  const url = "https://example.invalid/catalog";
  const get = vi.fn(async () =>
    Response.json(
      web.map(({ source, ...quote }) => ({ ...quote, url: source.url })),
    ),
  );
  vi.stubEnv("KAI_PRICE_CATALOG_URL", url);
  vi.stubGlobal("fetch", get);
  try {
    const lookup = catalogLookup(new AbortController().signal);
    const result = await assessPrices({ ...inputs, quotes: [] }, lookup);
    expect(result.lines[2].mean).toBe(32000);
    expect(get.mock.calls).toEqual([
      [
        url,
        {
          signal: expect.any(AbortSignal),
          redirect: "error",
          cache: "no-store",
        },
      ],
    ]);
    get.mockResolvedValueOnce(Response.json([{ url: "invalid" }]));
    expect(await catalogLookup(new AbortController().signal)("cerco")).toEqual(
      [],
    );
    get.mockRejectedValueOnce(new Error("offline"));
    expect(await catalogLookup(new AbortController().signal)("cerco")).toEqual(
      [],
    );
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it("rejects ambiguous file authorization and invalid Partida links", () => {
  const files = pricingFiles();
  expect(() =>
    pricingInputs(
      [...files, { ...files[1], id: "another-copy" }],
      "123-1-LR25",
    ),
  ).toThrow(/archivo/);
  const invalid = {
    ...plan,
    supplies: [
      { ...plan.supplies[0], use: { itemId: "missing", kind: "labor" } },
    ],
  };
  expect(() =>
    pricingInputs(
      [{ ...files[0], pages: [JSON.stringify(invalid)] }],
      "123-1-LR25",
    ),
  ).toThrow(/pauta/);
});
