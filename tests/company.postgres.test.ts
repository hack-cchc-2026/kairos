import "dotenv/config";
import { execFileSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { companyProfiles } from "../src/server/schema";
import {
  readCompanyProfile,
  saveCompanyProfile,
} from "../src/server/company-store";
import { demoCompany } from "../src/offers/demo-company";

const account = async (role: "buyer" | "supplier") => {
  const row = {
    id: crypto.randomUUID(),
    name: "Cuenta de prueba",
    email: crypto.randomUUID() + "@example.invalid",
    role,
  };

  await db.insert(user).values(row);

  return row;
};

const seed = (email: string) =>
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-company.ts", email], {
    stdio: "pipe",
  });

afterAll(() => db.$client.end());

describe("the Ficha de empresa store", () => {
  it("reads an empty Ficha for an account that declared nothing", async () => {
    const supplier = await account("supplier");

    expect(await readCompanyProfile(supplier.id)).toEqual({});
  });

  it("replaces the Ficha with a valid one and refuses an invalid one", async () => {
    const supplier = await account("supplier");

    await saveCompanyProfile(supplier.id, { regions: ["Región de Ñuble"] });
    await saveCompanyProfile(supplier.id, demoCompany);

    expect(await readCompanyProfile(supplier.id)).toEqual(demoCompany);
    await expect(
      saveCompanyProfile(supplier.id, { amountRange: { min: 2, max: 1 } }),
    ).rejects.toThrow();
    expect(await readCompanyProfile(supplier.id)).toEqual(demoCompany);
  });

  it("records the schema version it was written with", async () => {
    const supplier = await account("supplier");

    await saveCompanyProfile(supplier.id, demoCompany);

    const [row] = await db
      .select()
      .from(companyProfiles)
      .where(eq(companyProfiles.ownerId, supplier.id));

    expect(row.schemaVersion).toBe(1);
  });
});

describe("the demo Ficha seed", () => {
  it("loads the example Ficha into a supplier account, twice without change", async () => {
    const supplier = await account("supplier");

    seed(supplier.email);
    seed(supplier.email);

    expect(await readCompanyProfile(supplier.id)).toEqual(demoCompany);
  });

  it("refuses a buyer account and an unknown email", async () => {
    const buyer = await account("buyer");

    expect(() => seed(buyer.email)).toThrow();
    expect(() => seed("nadie@example.invalid")).toThrow();
    expect(await readCompanyProfile(buyer.id)).toEqual({});
  });
});
