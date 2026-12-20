import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { tenders } from "../src/server/schema";
import { openOffer } from "../src/server/offer-thread";
import { writeOfferPart } from "../src/server/offer-store";
import { receivedOffers } from "../src/server/received-offers";
import { sentBeforeReviews } from "./historical-offer";
import { demoTender } from "../src/tenders/demo";
import { publicTender } from "../src/tenders/rules";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { assessArea, viabilityPart } from "../src/offers/viability";
import { demoCompany } from "../src/offers/demo-company";
import { completeOffer, totalAt } from "./complete-offer";

const account = async (role: "buyer" | "supplier") => {
  const id = crypto.randomUUID();
  await db.insert(user).values({
    id,
    name: role,
    email: id + "@example.invalid",
    role,
  });
  return id;
};

async function publishedBy(ownerId: string) {
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId,
      status: "published",
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: {
        ...demoTender,
        general: { ...demoTender.general, name: "Licitación de prueba" },
      },
      publishedAt: new Date(),
    })
    .returning();
  return row.id;
}

const tender = publicTender(demoTender);
const unitPrice = 1000;
const total = totalAt(tender, unitPrice);
const viability = viabilityPart(
  assessArea(
    { tender, company: demoCompany, evidence: [], today: "2026-12-19" },
    "legal",
  ),
  "Motivo legal del oferente.",
);

async function offerTo(tenderId: string, send: boolean) {
  const ownerId = await account("supplier");
  const { offerId } = await openOffer({ tenderId, ownerId });
  for (const write of completeOffer(tender, unitPrice))
    await writeOfferPart({ id: offerId, ownerId, writer: "user", write });
  await writeOfferPart({
    id: offerId,
    ownerId,
    writer: "user",
    write: { part: "doubts", value: ["¿Hay visita a terreno?"] },
  });
  await writeOfferPart({
    id: offerId,
    ownerId,
    writer: "legal-analyst",
    write: { part: "legalViability", value: viability },
  });
  if (send) await sentBeforeReviews(offerId);
  return offerId;
}

afterAll(() => db.$client.end());

describe("the Ofertas a buyer receives", () => {
  it("show each sent Oferta in the published order, with its total and no notes of the bidder", async () => {
    const buyer = await account("buyer");
    const tenderId = await publishedBy(buyer);
    const sent = await offerTo(tenderId, true);
    await offerTo(tenderId, false);

    const [received, ...others] = await receivedOffers(buyer);

    expect(others).toEqual([]);
    expect(received).toMatchObject({ id: sent, tenderId, total });
    expect(received.tenderName).toBe("Licitación de prueba");
    expect(received.annexes.map((annex) => annex.id)).toEqual([
      "anexo-1",
      "anexo-2",
      "anexo-3",
    ]);
    expect(received.annexes[0].fields.map((field) => field.label)).toEqual(
      tender.annexes[0].fields.map((field) => field.label),
    );
    expect(
      received.technical.map((section) => section.criterion?.name),
    ).toEqual(tender.technicalOffer.map(() => "Propuesta técnica"));
    expect(received.economic.map((line) => [line.id, line.unitPrice])).toEqual(
      tender.items.map((item) => [item.id, unitPrice]),
    );
    const shown = JSON.stringify(received);
    expect(shown).not.toContain("visita a terreno");
    expect(shown).not.toContain("Motivo legal del oferente");
    expect(shown).not.toContain("Insumo de prueba");
    expect(received).not.toHaveProperty("viability");
  });

  it("carry only the published parts: no Ficha, APU, Viabilidad, Dudas or history", async () => {
    const buyer = await account("buyer");
    const sent = await offerTo(await publishedBy(buyer), true);
    const [received] = await receivedOffers(buyer);

    expect(received.id).toBe(sent);
    expect(Object.keys(received).sort()).toEqual([
      "annexes",
      "economic",
      "id",
      "submittedAt",
      "technical",
      "tenderId",
      "tenderName",
      "total",
    ]);
    for (const line of received.economic)
      expect(Object.keys(line).sort()).toEqual([
        "description",
        "id",
        "quantity",
        "total",
        "unit",
        "unitPrice",
      ]);
    const shown = JSON.stringify(received);
    for (const hidden of [
      "Insumo de prueba",
      "Motivo legal del oferente",
      "¿Hay visita a terreno?",
      "legalViability",
      "doubts",
      "revision",
    ])
      expect(shown).not.toContain(hidden);
  });

  it("are only those sent to the buyer's own tenders", async () => {
    const [owner, other] = [await account("buyer"), await account("buyer")];
    await offerTo(await publishedBy(owner), true);

    expect(await receivedOffers(other)).toEqual([]);
  });
});
