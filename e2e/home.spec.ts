import { execFileSync } from "node:child_process";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, tenders } from "../src/server/schema";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { pdf } from "../tests/pdf.mjs";
import { seedTechnical } from "../tests/technical-setup";
import { expectHome, signIn, signUp } from "./sign-up";
import { newChat, showConversation } from "./workspace";

// A published copy of the demo tender in a conversation of its own. Its own
// name keeps it apart from the demo in a supplier's list.
async function publish(ownerId: string) {
  const name = "Licitación de prueba " + crypto.randomUUID().slice(0, 8);
  const [chat] = await db
    .insert(conversations)
    .values({ userId: ownerId, title: name })
    .returning();
  await db.insert(tenders).values({
    ownerId,
    conversationId: chat.id,
    status: "published",
    schemaVersion: TENDER_SCHEMA_VERSION,
    data: { ...demoTender, general: { ...demoTender.general, name } },
    publishedAt: new Date(),
  });
  return name;
}

// Each row of Mis licitaciones links to its conversation.
const rows = (page: Page) => page.locator('a[href^="/chat?id="]');

// Mis licitaciones without a Licitación or an Oferta: no rows and no composer.
async function expectEmptyHome(page: Page) {
  await expectHome(page);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar" })).toHaveCount(0);
}

// The home has no composer to wait for: a click before hydration is lost, so
// a control is clicked again until what it opens shows up.
async function follow(control: Locator, opened: Locator) {
  await expect(async () => {
    if (!(await opened.isVisible())) await control.click({ timeout: 1000 });
    await expect(opened).toBeVisible({ timeout: 2000 });
  }).toPass();
}

async function startFromHome(page: Page, name: string) {
  const fresh = page.getByRole("button", { name, exact: true });
  await follow(
    page.getByRole("button", { name: "Cuenta", exact: true }),
    fresh,
  );
  await fresh.click();
}

async function registeredTenders(page: Page) {
  await startFromHome(page, "Nueva licitación");
  const choices = page.getByRole("dialog", { name: "Nueva licitación" });
  await expect(
    choices.getByRole("button", { name: /Crear nueva licitación/ }),
  ).toBeDisabled();
  await choices
    .getByRole("button", { name: /Crear a partir de existente/ })
    .click();
  const catalog = page.getByRole("dialog", {
    name: "Licitaciones registradas",
  });
  await expect(catalog).toBeVisible();
  return catalog;
}

async function leaveEmptyCatalog(page: Page, width: number) {
  const catalog = await registeredTenders(page);
  await expect(
    catalog.getByText("Aún no hay licitaciones registradas en tu cuenta."),
  ).toBeVisible();
  const back = catalog.getByRole("button", { name: "Volver" });
  const close = catalog.getByRole("button", { name: "Cerrar", exact: true });
  if (width < 700) {
    for (const control of [back, close]) {
      await control.click({ trial: true });
      const shortestSide = await control.evaluate((button) => {
        const { width, height } = button.getBoundingClientRect();
        return Math.min(width, height);
      });
      expect(shortestSide).toBeGreaterThanOrEqual(44);
    }
  }
  await back.click();
  await expect(
    page.getByRole("dialog", { name: "Nueva licitación" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await closeAccountAfterChooser(page);
}

async function closeAccountAfterChooser(page: Page) {
  const account = page.getByRole("dialog", { name: "Cuenta" });
  await expect(account).toBeVisible();
  await expect(
    account.getByRole("button", { name: "Nueva licitación" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(account).toBeHidden();
  await expectHome(page);
}

const previous = "2345-96-LR26";
const documents = [
  { name: `Bases-${previous}-visadas.pdf`, page: "Plazo de doce meses." },
  { name: `Anexo_${previous}_3.pdf`, page: "Visita a terreno el 05-03-2025." },
];

async function expectRecoveredStart(page: Page) {
  await showConversation(page);
  const log = page.getByRole("region", { name: "Conversación", exact: true });
  const message = log.getByRole("group", { name: "Tú", exact: true });
  await expect(message).toHaveCount(1);
  await expect(message.getByText(/limpieza de quebradas 2027/)).toContainText(
    previous,
  );
  await expect(message.getByText(/\.pdf$/)).toHaveCount(2);
  for (const { name } of documents)
    await expect(message.getByText(name, { exact: true })).toBeVisible();
  const reply = log.getByRole("group", { name: "KAI", exact: true });
  await expect(reply).toHaveCount(1);
  await expect(reply).toContainText("Recuperé 2 documentos editables");
  await expect(reply).toContainText(
    "¿Qué te gustaría modificar en la nueva licitación?",
  );
  await expect(reply).not.toContainText("¿Qué objetivo");
}

// Back from a conversation without a message, by keyboard. Leaving it adds
// no row to Mis licitaciones.
async function backHome(page: Page) {
  const back = page.getByRole("link", { name: "Volver a mis licitaciones" });
  await back.focus();
  await back.press("Enter");
  await expectEmptyHome(page);
}

const roles = [
  {
    role: "Comprador",
    agent: "KAI",
    start: "Nueva licitación",
    link: "Ofertas recibidas",
    other: "Licitaciones",
  },
  {
    role: "Proveedor",
    agent: "Bob",
    start: "Nuevo chat",
    link: "Licitaciones",
    other: "Ofertas recibidas",
  },
] as const;

for (const { role, agent, start } of roles)
  for (const width of [390, 1440])
    test.describe(`${agent} empty home ${width}`, () => {
      test.use({ viewport: { width, height: 850 } });

      test("a new account starts on an empty Mis licitaciones and comes back from an unsent chat", async ({
        page,
      }) => {
        await signUp(page, role);
        await expectEmptyHome(page);
        const banner = page.getByRole("banner");
        await expect(banner.getByText(role)).toHaveCount(0);
        await expect(page.getByRole("button", { name: start })).toHaveCount(0);
        await expect(
          page.getByRole("link", { name: "Nueva licitación" }),
        ).toHaveCount(0);
        if (agent === "KAI")
          await expect(
            page.getByRole("region", { name: "Disponibles para postular" }),
          ).toHaveCount(0);

        await newChat(page);
        await expect(page.getByRole("heading", { name: agent })).toBeVisible();
        await expect(page.getByRole("tab")).toHaveCount(0);
        await backHome(page);

        if (agent === "KAI") {
          await leaveEmptyCatalog(page, width);
          await expectEmptyHome(page);
          return;
        }
        await startFromHome(page, start);
        await expect(page.getByLabel("Mensaje")).toBeEnabled();
        await expect(page.getByRole("heading", { name: agent })).toBeVisible();
        await expect(page.getByRole("tab")).toHaveCount(0);
        await backHome(page);
      });

      test("signing in again opens Mis licitaciones", async ({ page }) => {
        const password = crypto.randomUUID();
        const email = await signUp(page, role, "Test", password);
        const out = page.getByRole("button", { name: "Salir" });
        const account = page.getByRole("button", {
          name: "Cuenta",
          exact: true,
        });
        await follow(account, out);
        await out.click();
        await expect(page).toHaveURL((url) => url.pathname === "/");

        await signIn(page, email, password);
        await expectEmptyHome(page);
      });
    });

for (const { role, agent, start, link, other } of roles)
  test(`${agent} keeps account actions in reach while browsing long chat lists`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    const email = await signUp(page, role);
    const [owner] = await db.select().from(user).where(eq(user.email, email));
    const chats = Array.from({ length: 25 }, (_, i) => ({
      userId: owner.id,
      title: `Reposición de pavimentos y veredas en el sector norte, tramo ${i}`,
    }));
    await db.insert(conversations).values(chats);

    const trigger = page.getByRole("button", { name: "Cuenta", exact: true });
    const menu = page.getByRole("dialog", { name: "Cuenta" });
    await follow(trigger, menu);
    const saved = menu.getByRole("link", { name: /Reposición/ });
    await expect(saved).toHaveCount(chats.length);
    const sizes = await menu
      .locator("button, a")
      .evaluateAll((rows) =>
        rows.map((row) => row.getBoundingClientRect().height),
      );
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    expect(
      await menu.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await saved.last().focus();
    await expect(saved.last()).toBeInViewport();
    await expect(menu.getByRole("button", { name: start })).toBeInViewport();
    await expect(menu.getByRole("button", { name: "Salir" })).toBeInViewport();
    await expect(menu.getByText(role, { exact: true })).toBeVisible();
    await expect(
      menu.getByRole("link", { name: link, exact: true }),
    ).toBeInViewport();
    await expect(
      menu.getByRole("link", { name: other, exact: true }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

test("a supplier explores the published Licitaciones from the empty home", async ({
  page,
}) => {
  await signUp(page, "Proveedor");
  const catalog = page.getByRole("link", { name: "Licitaciones", exact: true });
  await follow(
    page.getByRole("button", { name: "Cuenta", exact: true }),
    catalog,
  );
  await catalog.click();
  await expect(
    page.getByRole("heading", { name: "Licitaciones publicadas" }),
  ).toBeVisible();
});

test("a supplier prepares an Oferta from Disponibles para postular and finds it in Mis licitaciones", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const buyer = await browser.newPage({ baseURL });
  const [owner] = await db
    .select()
    .from(user)
    .where(eq(user.email, await signUp(buyer, "Comprador")));
  await buyer.close();
  const name = await publish(owner.id);

  const email = await signUp(page, "Proveedor");
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-company.ts", email], {
    stdio: "pipe",
  });
  await page.reload();
  await expectEmptyHome(page);
  // A published Licitación without an Oferta of this supplier waits here.
  const available = page.getByRole("region", {
    name: "Disponibles para postular",
  });
  const listed = available.getByRole("listitem").filter({ hasText: name });
  await expect(listed).toHaveCount(1);
  const prepare = listed.getByRole("button", { name: "Preparar oferta" });
  await expect(async () => {
    if (await prepare.isVisible()) await prepare.click({ timeout: 1000 });
    await expect(page).toHaveURL(/id=/, { timeout: 3000 });
  }).toPass();
  const id = new URL(page.url()).searchParams.get("id");
  await expect(page.getByText(/^Recomendación: /)).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByLabel("Mensaje")).toBeEnabled();

  await page.getByRole("link", { name: "Volver a mis licitaciones" }).click();
  await expectHome(page);
  // The Oferta now belongs to Mis licitaciones and leaves the available list.
  await expect(page.locator(`a[href="/chat?id=${id}"]`)).toContainText(name);
  await expect(listed).toHaveCount(0);
});

for (const width of [390, 1440])
  test.describe("home " + width, () => {
    test.use({ viewport: { width, height: 850 } });
    test("a buyer finds each Licitación in Mis licitaciones and comes back to it", async ({
      page,
    }) => {
      const email = await signUp(page, "Comprador");
      // An account without a Licitación still lands in Mis licitaciones.
      await expectEmptyHome(page);
      const [account] = await db
        .select()
        .from(user)
        .where(eq(user.email, email));
      const draft = await seedTechnical(account.id);
      await publish(account.id);
      await page.goto("/chat");
      await expect(
        page.getByRole("heading", { name: "Mis licitaciones" }),
      ).toBeVisible();
      const current = page.getByRole("region", { name: "En curso" });
      const past = page.getByRole("region", { name: "Anteriores" });
      await expect(current.getByRole("link")).toHaveCount(1);
      // The draft still lacks parts and a confirmed amount.
      await expect(current.getByRole("link")).toContainText("En preparación");
      await expect(past.getByRole("link")).toContainText("Publicada");
      await expect(past.getByRole("link")).toContainText(
        demoTender.general.buyer.name,
      );
      await expect(page.getByRole("button", { name: "Enviar" })).toHaveCount(0);
      const row = await current.getByRole("link").boundingBox();
      expect(row?.height).toBeGreaterThanOrEqual(44);

      await current.getByRole("link").click();
      await expect(page).toHaveURL(/id=/);
      expect(new URL(page.url()).searchParams.get("id")).toBe(
        draft.conversation.id,
      );
      await expect(page.getByLabel("Mensaje")).toBeEnabled();
      await page
        .getByRole("link", { name: "Volver a mis licitaciones" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Mis licitaciones" }),
      ).toBeVisible();

      const catalog = await registeredTenders(page);
      await expect(
        catalog.getByText(/Aún no hay licitaciones registradas/),
      ).toBeVisible();
      await catalog
        .getByRole("button", { name: "Cerrar", exact: true })
        .click();
      await closeAccountAfterChooser(page);
    });

    test("a buyer starts one conversation with both registered documents", async ({
      page,
    }) => {
      await signUp(page, "Comprador");
      await newChat(page);
      await page.locator("input[type=file]").setInputFiles(
        documents.map(({ name, page: text }) => ({
          name,
          mimeType: "application/pdf",
          buffer: pdf([previous + " Limpieza de quebradas.", text]),
        })),
      );
      const message = page.getByLabel("Mensaje");
      await message.fill("Reconstruye la licitación " + previous);
      await page.getByRole("button", { name: "Enviar", exact: true }).click();
      await expect(message).toHaveValue("");
      await expect(message).toBeEnabled();
      await expect(page).toHaveURL(/\/chat\?id=/);
      const source = page.url();
      await page
        .getByRole("link", { name: "Volver a mis licitaciones" })
        .click();
      await expectHome(page);

      const catalog = await registeredTenders(page);
      const choice = catalog.getByRole("button", {
        name: /2345-96-LR26 · 2 documentos/,
      });
      let submissions = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && request.url().endsWith("/turns"))
          submissions++;
      });
      await choice.click();
      await expect(page).toHaveURL(/\/chat\?id=/);
      const created = page.url();
      expect(created).not.toBe(source);
      await expectRecoveredStart(page);
      await page.reload();
      await expect(page).toHaveURL(created);
      await expectRecoveredStart(page);
      expect(submissions).toBe(1);
    });
  });

test("an invalid id or another account's conversation returns to the list", async ({
  page,
  browser,
  baseURL,
}) => {
  const email = await signUp(page, "Comprador");
  const [owner] = await db.select().from(user).where(eq(user.email, email));
  const draft = await seedTechnical(owner.id);
  const supplier = await browser.newPage({ baseURL });
  try {
    await signUp(supplier, "Proveedor");
    for (const id of ["not-a-uuid", draft.conversation.id]) {
      await supplier.goto("/chat?id=" + id);
      await expectEmptyHome(supplier);
    }
  } finally {
    await supplier.close();
  }
});
