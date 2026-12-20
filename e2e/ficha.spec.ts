import { expect, test, type Locator, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import {
  tenders,
  conversations,
  amountConfirmations,
} from "../src/server/schema";
import { user } from "../src/server/auth-schema";
import { DEMO_PUBLISHED_AT, demoTender } from "../src/tenders/demo";
import { need, unconfirmedAmounts } from "../src/tenders/history";
import { checkPublish, Rejected } from "../src/tenders/rules";
import { tenderDocument, TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { previousTenderPdfs } from "../tests/previous-tender";
import { signUp } from "./sign-up";
import { newChat, openTab, showConversation } from "./workspace";
import "./technical-review";

// The pool is shared by every spec in this worker, such as home and tree, so
// it stays open until the worker exits.

async function publishBlockers(conversation: string) {
  const id = new URL(conversation).searchParams.get("id") ?? "";
  const [stored] = await db
    .select()
    .from(tenders)
    .where(eq(tenders.conversationId, id));
  const completed = tenderDocument.parse({
    ...tenderDocument.parse(stored.data),
    costing: demoTender.costing,
    procedure: demoTender.procedure,
    schedule: demoTender.schedule,
    budget: demoTender.budget,
    requisites: demoTender.requisites,
    criteria: demoTender.criteria,
    bases: demoTender.bases,
    annexes: demoTender.annexes,
    technicalOffer: demoTender.technicalOffer,
  });

  try {
    checkPublish(
      { status: stored.status, data: completed },
      "kai",
      new Date(DEMO_PUBLISHED_AT),
      unconfirmedAmounts(completed, need.parse(stored.need)),
    );

    return [];
  } catch (error) {
    if (!(error instanceof Rejected)) throw error;

    return error.issues.map((issue) => issue.path).sort();
  }
}

const pdfs = previousTenderPdfs().map(({ name, bytes }) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(bytes),
}));

async function send(page: Page, text: string, files: typeof pdfs) {
  await showConversation(page);
  await page.getByLabel("Mensaje").fill(text);
  await page.locator("input[type=file]").setInputFiles(files);
  await page.getByRole("button", { name: "Enviar" }).click();
}

const row = (page: Page, label: string) =>
  page.locator("dl > div").filter({
    has: page
      .getByRole("term")
      .filter({ hasText: new RegExp("^" + label + "$") }),
  });

const turnFinished = (page: Page) =>
  page.waitForEvent("requestfinished", {
    predicate: (request) =>
      request.method() === "POST" &&
      /^\/api\/conversations\/[^/]+\/turns$/.test(
        new URL(request.url()).pathname,
      ),
    timeout: 20000,
  });

const pageInside = (source: Locator) =>
  source.evaluate((button) => {
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let last: Node | null = null;

    for (let node = walker.nextNode(); node; node = walker.nextNode())
      last = node;

    if (!last) return false;

    range.selectNodeContents(last);

    return (
      range.getBoundingClientRect().right <=
      button.getBoundingClientRect().right
    );
  });

test("the demo rebuilds the Ficha from the previous tender's PDFs, leaves the awarded amount to confirm on its marked page, keeps that page a touch target on a phone and records the amounts the buyer confirms while the new budget still requires final confirmation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const registered = /Registré la recompra de la licitación 2345-96-LR26/;
  const rebuilt = /Reconstruí la Ficha desde 4 PDF/;
  await signUp(page, "Comprador");
  await newChat(page);
  const first = turnFinished(page);
  await send(page, "Recompra de la licitación 2345-96-LR26.", pdfs.slice(0, 3));
  await first;
  await expect(page.getByText(registered)).toBeVisible();
  const conversation = page.url();
  await page.reload({ waitUntil: "commit" });
  const second = turnFinished(page);
  await send(page, "Te adjunto el acta de adjudicación.", pdfs.slice(3));
  await second;
  expect(page.url()).toBe(conversation);
  await page.reload();
  await expect(page.getByText(registered)).toBeVisible({ timeout: 20000 });
  const reply = page.getByText(rebuilt);
  await expect(reply).toBeVisible();
  await expect(reply).toContainText(
    "Montos que Abastecimiento debe confirmar en su página:",
  );
  await expect(reply).toContainText(
    "dice «Monto adjudicado: $234.892.700 impuestos incluidos.» en la página 1.",
  );
  await openTab(page, "Ficha");
  const awarded = row(page, "Monto adjudicado");
  const source = awarded.getByRole("button", {
    name: /acta de adjudicación .*· pág\. 1/,
  });
  await expect(awarded.getByRole("definition")).toContainText(
    "Pendiente · Abastecimiento",
  );
  await expect(awarded.getByRole("definition")).toContainText(
    "dice «Monto adjudicado: $234.892.700 impuestos incluidos.» en la página 1.",
  );
  const awardedOn = row(page, "Adjudicación");
  await expect(awardedOn.getByRole("definition")).toContainText("23-10-2026");
  await expect(
    awardedOn.getByRole("button", { name: /acta de adjudicación .*· pág\. 1/ }),
  ).toBeVisible();
  await expect(row(page, "Presupuesto disponible")).toContainText(
    "Pendiente · Finanzas",
  );
  await source.click();
  await expect(page.getByRole("dialog").locator("mark")).toHaveText(
    "Monto adjudicado: $234.892.700 impuestos incluidos.",
  );
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await source.scrollIntoViewIfNeeded();
  expect((await source.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(await pageInside(source)).toBe(true);
  expect(await publishBlockers(conversation)).toEqual([
    "budget.available",
    "previousTender.awardedAmount",
    "previousTender.estimatedAmount",
    "previousTender.unitAmounts",
  ]);
  await showConversation(page);
  const third = turnFinished(page);
  await send(
    page,
    "Confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.",
    [],
  );
  await third;
  await page.reload();
  await showConversation(page);
  const confirmed = page.getByText(/Registré los montos que confirmaste/);
  await expect(confirmed).toBeVisible({ timeout: 20000 });
  await expect(confirmed).toContainText(
    "Ningún monto de la licitación anterior bloquea la publicación.",
  );
  await openTab(page, "Ficha");
  for (const [label, amount] of [
    ["Monto estimado", "$500.000.000"],
    ["Monto adjudicado", "$234.892.700"],
    ["Montos unitarios adjudicados", "$2.301.000"],
  ]) {
    const shown = row(page, label).getByRole("definition");
    await expect(shown).toContainText(amount);
    await expect(shown).toContainText("Confirmado por Abastecimiento");
  }
  await expect(page.getByText("Pendiente · Abastecimiento")).toHaveCount(0);
  expect(await publishBlockers(conversation)).toEqual(["budget.available"]);
  expect(errors).toEqual([]);
});

test("K5 requires an explicit review per amount and keeps publication separate", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000);
  const email = await signUp(page, "Comprador");
  await page.waitForURL("**/chat");
  const [buyer] = await db.select().from(user).where(eq(user.email, email));
  const [chat] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning();
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId: buyer.id,
      conversationId: chat.id,
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: { ...demoTender, budget: { available: 125000000 } },
    })
    .returning();
  await page.goto("/chat?id=" + chat.id);
  await page.getByLabel("Mensaje").fill("Todo bien, publica");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText(/revisión final/i)).toBeVisible({
    timeout: 15000,
  });
  await openTab(page, "Ficha");
  await page.getByRole("link", { name: "Revisión final" }).click();
  const check = page.getByRole("checkbox", { name: /Confirmo/ });
  const publish = page.getByRole("button", { name: "Publicar Licitación" });
  const amount = page.getByLabel("Monto en pesos");
  const confirm = page.getByRole("button", { name: "Confirmar monto" });
  await expect(
    page.getByText("$125.000.000 CLP", { exact: true }),
  ).toBeVisible();
  await expect(check).toBeEnabled();
  await amount.focus();
  await amount.blur();
  await check.focus();
  await check.blur();
  await expect(check).not.toBeChecked();
  await expect(confirm).toBeDisabled();
  await expect(publish).toBeDisabled();
  const response = await page.request.post(
    "/api/conversations/" + chat.id + "/publish",
    {
      headers: { origin: String(baseURL) },
      data: { version: row.amountVersion },
    },
  );
  expect(response.status()).toBe(422);
  await check.check();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(publish).toBeEnabled();
  await amount.fill("130000000");
  await expect(publish).toBeDisabled();
  await page.getByRole("button", { name: "Guardar monto" }).click();
  await expect(
    page.getByText("$130.000.000 CLP", { exact: true }),
  ).toBeVisible();
  await expect(check).not.toBeChecked();
  await expect(publish).toBeDisabled();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    for (const dark of [false, true]) {
      await page.evaluate(
        (value) => document.documentElement.classList.toggle("dark", value),
        dark,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      expect((await publish.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  }
  await check.check();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(publish).toBeEnabled();
  const receipts = await db
    .select()
    .from(amountConfirmations)
    .where(eq(amountConfirmations.tenderId, row.id))
    .orderBy(amountConfirmations.createdAt);
  expect(
    receipts.map((receipt) => [receipt.confirmedBy, receipt.amount]),
  ).toEqual([
    [buyer.id, 125000000],
    [buyer.id, 130000000],
  ]);
  const [stored] = await db
    .select()
    .from(tenders)
    .where(eq(tenders.id, row.id));
  expect(stored.status).toBe("draft");
});

test("final review identifies open fields of the same team on phones and desktops", async ({
  page,
}) => {
  const email = await signUp(page, "Comprador");
  const [buyer] = await db.select().from(user).where(eq(user.email, email));
  const [chat] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning();
  const pending = {
    pending: { role: "procurement" as const, reason: "Falta información." },
  };
  await db.insert(tenders).values({
    ownerId: buyer.id,
    conversationId: chat.id,
    schemaVersion: TENDER_SCHEMA_VERSION,
    data: {
      requirement: {
        objective: pending,
        scope: "Instalación de luminarias",
        exclusions: pending,
      },
    },
  });
  await page.goto("/chat/review?id=" + chat.id);
  const list = page.getByRole("list", { name: "Pendientes para publicar" });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(list).toContainText("Completa «Partidas».");
    await expect(list).toContainText(
      "Requerimiento · Objetivo · Abastecimiento",
    );
    await expect(list).toContainText(
      "Requerimiento · Exclusiones · Abastecimiento",
    );
    await expect(list).not.toContainText(
      /technicalOffer|procurement|Falta items/,
    );
    await expect(
      page.getByRole("button", { name: "Publicar Licitación" }),
    ).toBeDisabled();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
