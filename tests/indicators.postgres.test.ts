import { afterAll, beforeAll, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { db } from "../src/server/db";
import { conversion, demoClassification } from "./indicator-demo";
import { missingSections } from "../src/tenders/prepare-bases";
import { demoTender } from "../src/tenders/demo";

beforeAll(async () => {
  if (
    !/^bob_test_[a-f0-9]{32}$/.test(
      new URL(
        process.env.DATABASE_URL ?? "postgres://localhost/",
      ).pathname.slice(1),
    )
  )
    throw new Error("Use the temporary PostgreSQL test database.");
  const fixture = await readFile(
    "tests/fixtures/K9-indicadores-2026-12.sql",
    "utf8",
  );
  await db.$client.query(fixture);
  await db.$client.query(fixture);
});
afterAll(() => db.$client.end());
it("loads 33 distinct rates and converts every daily UF without a provider", async () => {
  const { rows } = await db.$client
    .query(`select count(*)::int as count, count(distinct (unit,effective_on))::int as unique_rates,
 count(*) filter (where unit='UF' and source_url='https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'
 and kai.convert_amount(1,'UF','CLP',effective_on)=clp_per_unit)::int as daily
 from kai.indicator_rates`);
  expect(rows).toEqual([{ count: 33, unique_rates: 33, daily: 31 }]);
  const date = "2026-12-19T15:00:00Z";
  expect(await conversion("UTA", date)).toMatchObject({ clp: "873624.00" });
  expect(await conversion("UTM", date, "12")).toMatchObject({
    clp: "873624.00",
  });
  expect(await conversion("UTM", date, "0.5")).toMatchObject({
    clp: "36401.00",
  });
});
it("uses Santiago midnight for UF and month boundaries for UTM", async () => {
  expect(await conversion("UF", "2026-12-20T02:59:59Z")).toMatchObject({
    date: "2026-12-19",
    clp: "41582.10",
  });
  expect(await conversion("UF", "2026-12-20T03:00:00Z")).toMatchObject({
    date: "2026-12-20",
    clp: "41590.13",
  });
  expect(await conversion("UTM", "2027-01-01T02:59:59Z")).toMatchObject({
    date: "2026-12-31",
    clp: "72802.00",
  });
});
it.each([
  [364010000, false],
  [364010001, true],
] as const)(
  "classifies %i pesos before rounding",
  async (amount, mandatoryAnalysis) => {
    const result = await demoClassification(
      amount,
      "2026-12-19T12:00:00-03:00",
    );
    expect(result).toMatchObject({
      rate: {
        unit: "UTM",
        date: "2026-12-19",
        source: "https://www.sii.cl/valores_y_fechas/utm/utm2026.htm",
      },
      procedure: { type: "LR", mandatoryAnalysis, utmValue: 72802 },
    });
  },
);
it("keeps missing units and dates pending even where the app's monthly table has a value", async () => {
  const outside = "2027-01-01T03:00:00Z";
  expect((await conversion("UF", outside)).clp).toBeNull();
  expect((await conversion("UTM", null)).clp).toBeNull();
  expect(await conversion("missing", "2026-12-19T05:00:00Z")).toMatchObject({
    clp: null,
    pending: { role: "finance" },
  });
  const { procedure } = await demoClassification(364010001, outside);
  expect(procedure.utm).toHaveProperty("pending.role", "finance");
  expect(procedure.type).toBeUndefined();
  expect(
    missingSections({
      items: demoTender.items,
      requirement: demoTender.requirement,
      procedure,
    })?.map((w) => w.part),
  ).toContain("annexes");
});
