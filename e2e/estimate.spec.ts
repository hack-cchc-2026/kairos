import { test, expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { tenders } from "../src/server/schema";
import { searchPath } from "../src/server/search-path";
import { tenderDocument } from "../src/tenders/schema";
import { item, removalFiles, removalPlan } from "../tests/removal";
import { signUp } from "./sign-up";
import { newChat } from "./workspace";

async function send(page: Page, text: string) {
  const complete = page.waitForEvent("requestfinished", {
    predicate: (request) =>
      request.url().endsWith("/turns") && request.method() === "POST",
  });
  await page.getByLabel("Mensaje").fill(text);
  await page.getByRole("button", { name: "Enviar" }).click();
  await complete;
}
test("buyer uploads structured offers, drafts Bases and reviews consumption after reopening", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  await newChat(page);
  await send(page, "Recompra de la licitación 123-1-LR25.");
  const id = new URL(page.url()).searchParams.get("id");
  if (!id) throw new Error("Missing conversation");
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    options: searchPath,
  });
  await client.connect();
  try {
    const db = drizzle(client);
    const owned = eq(tenders.conversationId, id);
    const data = tenderDocument.parse({
      items: [item],
      requirement: {
        objective: "Limpiar la comuna.",
        scope: "Retirar residuos.",
        exclusions: [],
      },
      budget: { available: 250000 },
    });
    await db.update(tenders).set({ data }).where(owned);
    const files = removalFiles();
    files[0].pages = [JSON.stringify({ ...removalPlan, budgetScope: [item] })];
    await page.locator("input[type=file]").setInputFiles(
      files.map((file) => ({
        name: file.name,
        mimeType: "text/plain",
        buffer: Buffer.from(file.pages[0]),
      })),
    );
    await send(page, "Prepara las Bases para retirar 10 m³");
    await expect(
      page.getByText(/Ahorro potencial provisional · \$56\.800/),
    ).toBeVisible();
    const read = async () => {
      const [row] = await db.select().from(tenders).where(owned);
      return tenderDocument.parse(row.data);
    };
    const before = await read();
    expect(before.annexes?.length).toBeGreaterThan(0);
    await page.reload();
    await send(page, "APU rendimiento camion 0,12");
    await expect(
      page.getByText(/Ahorro potencial provisional · \$29\.200/),
    ).toBeVisible();
    const after = await read();
    expect(after.bases).toEqual(before.bases);
    expect(after.costing?.referenceBudget).toBe(220800);
    expect(after.budget).toEqual({ available: 250000 });
  } finally {
    await client.end();
  }
});
