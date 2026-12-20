import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { offers } from "../src/server/schema";

// An Oferta sent before ADR 0052 closed sending. The person can no longer send
// one, so what a buyer received is read from this history (T10).
export async function sentBeforeReviews(offerId: string) {
  const now = new Date();
  const [row] = await db
    .update(offers)
    .set({ status: "submitted", submittedAt: now, updatedAt: now })
    .where(eq(offers.id, offerId))
    .returning();

  return row;
}
