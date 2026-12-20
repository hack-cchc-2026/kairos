import "dotenv/config";
import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { offers } from "../src/server/schema";
import { OFFER_SCHEMA_VERSION, offerDocument } from "../src/offers/schema";
import { DEMO_TENDER_ID } from "../src/tenders/demo";

// Runs the statements of a migration again, as on a database that still holds
// the format before it.
const run = async (file: string) => {
  const statements = readFileSync(file, "utf8")
    .split("--> statement-breakpoint")
    .map((statement) => statement.replace(/^--.*$/gm, "").trim());

  for (const statement of statements) await db.execute(sql.raw(statement));
};
const migrate = () => run("drizzle/0006_offer_format_v2.sql");
const migrateToV3 = () => run("drizzle/0010_offer_format_v3.sql");

// A format 1 Oferta, written as SQL because format 2 no longer types its Viabilidad.
const legacyOffer = (status: "draft" | "submitted") =>
  storedOffer(1, status, {
    doubts: ["¿Hay visita a terreno?"],
    viability: {
      recommendation: "participate",
      economic: {
        verdict: "viable",
        reason: "Dentro del rango.",
        citations: [{ requisiteId: "r4", companyFact: "amountRange" }],
      },
    },
  });

// An Oferta stored as SQL in an earlier format, which the current one no longer types.
const storedOffer = async (
  version: number,
  status: "draft" | "submitted",
  data: object,
) => {
  const id = crypto.randomUUID();
  const ownerId = crypto.randomUUID();

  await db.insert(user).values({
    id: ownerId,
    name: "Oferente de prueba",
    email: ownerId + "@example.invalid",
    role: "supplier",
  });
  await db.execute(sql`
    insert into bob.offers (id, tender_id, owner_id, schema_version, status, submitted_at, data)
    values (${id}, ${DEMO_TENDER_ID}, ${ownerId}, ${version}, ${status},
      case when ${status} = 'submitted' then now() end, ${JSON.stringify(data)}::jsonb)`);

  return id;
};

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterAll(() => db.$client.end());

describe("moving stored Ofertas to format 2", () => {
  it("drops the format 1 Viabilidad of a draft and keeps the rest", async () => {
    const id = await legacyOffer("draft");

    await migrate();

    const [row] = await db.select().from(offers).where(eq(offers.id, id));

    expect(row.schemaVersion).toBe(2);
    expect(row.data).toEqual({ doubts: ["¿Hay visita a terreno?"] });
  });

  it("stops before touching a submitted Oferta in format 1", async () => {
    await legacyOffer("submitted");

    await expect(migrate()).rejects.toThrow();
  });
});

const area = (verdict: string) => ({
  verdict,
  reason: "Motivo " + verdict + ".",
  citations: [
    {
      status: "pending",
      tender: { path: "requisites.r1", quote: "Declaración jurada." },
      company: null,
    },
  ],
});
const web = {
  kind: "web",
  url: "https://ferreteria.example/saco-120",
  retrievedOn: "2026-12-19",
};
const byUser = { kind: "user", correctedOn: "2026-12-19" };
const pendingPrice = {
  pending: { role: "bidder", reason: "Confirmá el precio." },
};
const formatTwo = {
  doubts: ["¿Hay visita a terreno?"],
  viability: {
    recommendation: "participate-with-pending",
    economic: area("viable"),
    technical: area("viable-with-pending"),
    legal: area("viable-with-pending"),
  },
  economic: {
    p1: {
      unitPrice: pendingPrice,
      apu: {
        supplies: [
          {
            kind: "labor",
            description: "Jornal",
            unit: "día",
            yield: 0.01,
            price: { amount: 42000, source: byUser },
          },
          {
            kind: "material",
            description: "Saco",
            unit: "un",
            yield: 0.05,
            price: { amount: 1890, source: web },
          },
          {
            kind: "material",
            description: "Rejilla",
            unit: "un",
            yield: 0.1,
            price: { pending: { role: "bidder", reason: "Sin precio." } },
          },
        ],
        overheadPct: 15,
        profitPct: 10,
      },
    },
    p2: { unitPrice: 700 },
  },
};

describe("moving stored Ofertas to format 3", () => {
  it("splits a draft's Viabilidad into its areas and its APU into structure and prices, keeping the rest", async () => {
    const id = await storedOffer(2, "draft", formatTwo);
    const empty = await storedOffer(2, "draft", {});

    await migrateToV3();

    const [row] = await db.select().from(offers).where(eq(offers.id, id));
    const [bare] = await db.select().from(offers).where(eq(offers.id, empty));

    expect(row.schemaVersion).toBe(3);
    expect(row.data).toEqual({
      doubts: ["¿Hay visita a terreno?"],
      economicViability: area("viable"),
      technicalViability: area("viable-with-pending"),
      legalViability: area("viable-with-pending"),
      apu: {
        p1: {
          supplies: [
            {
              id: "s1",
              kind: "labor",
              description: "Jornal",
              unit: "día",
              yield: 0.01,
            },
            {
              id: "s2",
              kind: "material",
              description: "Saco",
              unit: "un",
              yield: 0.05,
            },
            {
              id: "s3",
              kind: "material",
              description: "Rejilla",
              unit: "un",
              yield: 0.1,
            },
          ],
        },
      },
      economic: {
        p1: {
          unitPrice: pendingPrice,
          prices: {
            s1: { kind: "labor", unit: "día", amount: 42000, source: byUser },
            s2: { kind: "material", unit: "un", amount: 1890, source: web },
            s3: { pending: { role: "bidder", reason: "Sin precio." } },
          },
          overheadPct: 15,
          profitPct: 10,
        },
        p2: { unitPrice: 700 },
      },
    });
    expect(offerDocument.safeParse(row.data).success).toBe(true);
    expect(bare).toMatchObject({ schemaVersion: 3, data: {} });
  });

  it("stops before touching a submitted Oferta in format 2", async () => {
    await storedOffer(2, "submitted", formatTwo);

    await expect(migrateToV3()).rejects.toThrow();
  });
});

it("upgrades only v3 drafts without touching submitted documents", async () => {
  const draft = await storedOffer(3, "draft", { doubts: ["old"] });
  const frozen = await storedOffer(3, "submitted", {});
  await run("drizzle/0012_offer_reviews.sql");
  const [changed] = await db.select().from(offers).where(eq(offers.id, draft));
  const [legacy] = await db.select().from(offers).where(eq(offers.id, frozen));
  expect(OFFER_SCHEMA_VERSION).toBe(4);
  expect(changed).toMatchObject({
    schemaVersion: 4,
    data: { doubts: ["old"] },
  });
  expect(legacy.schemaVersion).toBe(3);
});
