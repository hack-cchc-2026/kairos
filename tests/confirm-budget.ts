import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { tenders } from "../src/server/schema";
import { confirmAmount } from "../src/server/tender-store";
import { demoTender } from "../src/tenders/demo";

export async function confirmDemoBudget({
  id,
  ownerId,
}: {
  id: string;
  ownerId: string;
}) {
  const [row] = await db
    .select({ version: tenders.amountVersion })
    .from(tenders)
    .where(eq(tenders.id, id));
  await confirmAmount({ agent: "kai", userId: ownerId }, id, {
    ...row,
    confirmed: true,
    amount: demoTender.budget.available,
  });
}
