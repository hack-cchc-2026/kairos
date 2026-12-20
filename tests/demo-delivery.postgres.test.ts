import { execFileSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { tenders } from "../src/server/schema";
import { DEMO_TENDER_ID } from "../src/tenders/demo";

afterAll(() => db.$client.end());
const seed = (...args: string[]) =>
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts", ...args], {
    stdio: "pipe",
    encoding: "utf8",
  }).trim();
async function account(role: "buyer" | "supplier") {
  const id = crypto.randomUUID();
  const email = id + "@example.invalid";
  await db.insert(user).values({ id, email, role, name: "Demo" });
  return { id, email };
}
it("seeds a separate buyer-owned tender exactly once and refuses to reassign it", async () => {
  const buyer = await account("buyer");
  const supplier = await account("supplier");
  const other = await account("buyer");
  expect(() => seed(supplier.email)).toThrow();
  expect(() => seed("missing@example.invalid")).toThrow();
  seed();
  const id = seed(buyer.email);
  expect(id).not.toBe(DEMO_TENDER_ID);
  expect(seed(buyer.email)).toBe(id);
  expect(() => seed(other.email)).toThrow();
  const [saved] = await db.select().from(tenders).where(eq(tenders.id, id));
  expect(saved).toMatchObject({ ownerId: buyer.id, status: "published" });
});
