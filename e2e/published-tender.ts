// Start from a published Licitación belonging to the signed-in test buyer.
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { tenders } from "../src/server/schema";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";

try {
  const [buyer] = await db
    .select()
    .from(user)
    .where(eq(user.email, process.argv[2]));
  if (buyer?.role !== "buyer") throw new Error("Buyer required");
  const id = crypto.randomUUID();
  await db
    .insert(tenders)
    .values({
      id,
      ownerId: buyer.id,
      status: "published",
      publishedAt: new Date(),
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: {
        ...demoTender,
        general: { ...demoTender.general, name: "Entrega " + id },
      },
    });
  console.log(id);
} finally {
  await db.$client.end();
}
