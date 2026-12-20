import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { saveCompanyProfile } from "../src/server/company-store";
import { db } from "../src/server/db";
import { offers, tenders } from "../src/server/schema";
import { openOffer } from "../src/server/offer-thread";
import { machineryCommand } from "../src/profile/bob/machinery";
import { demoCompany } from "../src/offers/demo-company";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";

// B4 in the database: the count is private to one Oferta's conversation and
// writes nothing, so no figure reaches another Licitación (ADR 0060).
const account = (role: "buyer" | "supplier") => ({
  id: crypto.randomUUID(),
  name: role,
  email: crypto.randomUUID() + "@example.invalid",
  role,
});
const buyer = account("buyer");
const supplier = account("supplier");
const stranger = account("supplier");

async function published() {
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId: buyer.id,
      status: "published",
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: demoTender,
      publishedAt: new Date(),
    })
    .returning({ id: tenders.id });
  return row.id;
}

const ask = (conversationId: string, ownerId: string, text: string) =>
  machineryCommand(
    { conversationId, ownerId, text, history: [], files: [], artifact: null },
    AbortSignal.timeout(10000),
    () => {},
  );

const stored = async (id: string) =>
  (await db.select().from(offers).where(eq(offers.id, id)))[0];

beforeAll(async () => {
  await db.insert(user).values([buyer, supplier, stranger]);
  await saveCompanyProfile(supplier.id, demoCompany);
});
afterAll(() => db.$client.end());

describe("comparing the machinery a tender requires", () => {
  it("answers from the Ficha and writes nothing on either Oferta", async () => {
    const first = await openOffer({
      tenderId: await published(),
      ownerId: supplier.id,
    });
    const second = await openOffer({
      tenderId: await published(),
      ownerId: supplier.id,
    });
    const before = [await stored(first.offerId), await stored(second.offerId)];

    const reply = await ask(
      first.conversationId,
      supplier.id,
      "Compara la maquinaria: la licitación pide 3 retroexcavadoras.",
    );

    expect(reply?.text).toContain(
      "Tu Ficha declara 2: Retroexcavadora: 2, propia (machinery.m2).",
    );
    expect(reply?.text).toContain("Te faltarían 1 respecto de lo que indicas.");
    expect(reply?.text).toContain("el Requisito publicado sigue pendiente");
    expect([await stored(first.offerId), await stored(second.offerId)]).toEqual(
      before,
    );
  });

  it("asks to choose a tender first, and answers another account nothing from this Ficha", async () => {
    const { conversationId } = await openOffer({
      tenderId: await published(),
      ownerId: supplier.id,
    });

    const reply = await ask(
      conversationId,
      stranger.id,
      "Compara la maquinaria: la licitación pide 3 retroexcavadoras.",
    );

    expect(reply?.text).toMatch(/^Elige una licitación/);
    expect(reply?.text).not.toContain("Retroexcavadora");
  });
});
