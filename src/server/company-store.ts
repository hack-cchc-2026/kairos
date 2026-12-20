import { eq } from "drizzle-orm";
import { db } from "./db";
import { companyProfiles } from "./schema";
import { Problem } from "./files";
import {
  COMPANY_SCHEMA_VERSION,
  companyProfile,
  type CompanyProfile,
} from "../offers/company";

export async function readCompanyProfile(
  ownerId: string,
): Promise<CompanyProfile> {
  const [row] = await db
    .select()
    .from(companyProfiles)
    .where(eq(companyProfiles.ownerId, ownerId));

  if (!row) return {};

  if (row.schemaVersion !== COMPANY_SCHEMA_VERSION)
    throw new Problem(
      409,
      "La Ficha de empresa usa la versión de formato " +
        row.schemaVersion +
        ".",
    );

  return companyProfile.parse(row.data);
}

export async function saveCompanyProfile(ownerId: string, data: unknown) {
  const value = companyProfile.parse(data);
  const row = { data: value, schemaVersion: COMPANY_SCHEMA_VERSION };

  await db
    .insert(companyProfiles)
    .values({ ownerId, ...row })
    .onConflictDoUpdate({
      target: companyProfiles.ownerId,
      set: { ...row, updatedAt: new Date() },
    });

  return value;
}
