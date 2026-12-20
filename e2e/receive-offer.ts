// Publishes a copy of the demo tender owned by the buyer with the given email,
// and sends it a complete Oferta from a new supplier account, so a browser test
// can read what the buyer receives. All of it is example data.
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { tenders } from "../src/server/schema";
import { openOffer } from "../src/server/offer-thread";
import { writeOfferPart } from "../src/server/offer-store";
import { demoTender } from "../src/tenders/demo";
import { publicTender } from "../src/tenders/rules";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { completeOffer } from "../tests/complete-offer";
import { sentBeforeReviews } from "../tests/historical-offer";

try {
  const [buyer] = await db
    .select()
    .from(user)
    .where(eq(user.email, process.argv[2]));
  if (!buyer) throw new Error("No existe esa cuenta.");
  // Its own name keeps the copy apart from the demo in a supplier's list.
  const id = crypto.randomUUID().slice(0, 8);
  const [tender] = await db
    .insert(tenders)
    .values({
      ownerId: buyer.id,
      status: "published",
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: {
        ...demoTender,
        general: { ...demoTender.general, name: "Licitación de prueba " + id },
      },
      publishedAt: new Date(),
    })
    .returning();
  const supplier = crypto.randomUUID();
  await db.insert(user).values({
    id: supplier,
    name: "Oferente de ejemplo",
    email: supplier + "@example.invalid",
    role: "supplier",
  });
  const published = publicTender(demoTender);
  const { offerId } = await openOffer({
    tenderId: tender.id,
    ownerId: supplier,
  });
  for (const write of completeOffer(published, 1000))
    await writeOfferPart({
      id: offerId,
      ownerId: supplier,
      writer: "user",
      write,
    });
  // Sending is closed until the reviews exist (ADR 0052): the buyer reads an
  // Oferta sent before.
  await sentBeforeReviews(offerId);
  console.log("Licitación de prueba " + id);
} finally {
  await db.$client.end();
}
