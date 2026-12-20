// Loads the demo Ficha de empresa (example data) into an existing supplier account.
// Usage: npm run db:seed:company -- <email>
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { saveCompanyProfile } from "../src/server/company-store";
import { demoCompany } from "../src/offers/demo-company";

const email = process.argv[2];

try {
  if (!email) throw new Error("Indicá el email de la cuenta de proveedor.");

  const [account] = await db.select().from(user).where(eq(user.email, email));

  if (account?.role !== "supplier")
    throw new Error(
      "No hay una cuenta de proveedor con el email " + email + ".",
    );

  await saveCompanyProfile(account.id, demoCompany);
} finally {
  await db.$client.end();
}
