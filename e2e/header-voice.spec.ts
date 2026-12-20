import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import { eq } from "drizzle-orm";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, offers, tenders } from "../src/server/schema";
import { OFFER_SCHEMA_VERSION } from "../src/offers/schema";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { signUp } from "./sign-up";
import { fakeMicrophone, fakeMini } from "./voice";
import { startWork } from "../src/tenders/repurchase";
import { referenceTenders } from "../src/tenders/reference-tenders";
import { newChat, openAccount } from "./workspace";

test.use(fakeMicrophone);

const roles = [
  { role: "Proveedor", agent: "Bob" },
  { role: "Comprador", agent: "KAI" },
] as const;

type Role = (typeof roles)[number]["role"];

async function voiceToken(
  page: Page,
  token: (route: Route) => Promise<void> = (route) =>
    route.fulfill({ status: 503 }),
) {
  const requests: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith("/api/voice/"),
    (route) => {
      requests.push(route.request().headers()["x-voice-agent"]);
      return token(route);
    },
  );
  return requests;
}

async function publish(ownerId: string, conversationId: string | null) {
  const name = "Licitación de prueba " + crypto.randomUUID().slice(0, 8);
  const [tender] = await db
    .insert(tenders)
    .values({
      ownerId,
      conversationId,
      status: "published",
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: { ...demoTender, general: { ...demoTender.general, name } },
      publishedAt: new Date(),
    })
    .returning();
  return { id: tender.id, name };
}

async function listingFor(role: Role, email: string) {
  const [account] = await db.select().from(user).where(eq(user.email, email));
  const [chat] = await db
    .insert(conversations)
    .values({ userId: account.id, title: "Licitación de prueba" })
    .returning();
  if (role === "Comprador") {
    const tender = await publish(account.id, chat.id);
    return { chat: chat.id, name: tender.name };
  }
  const buyer = crypto.randomUUID();
  await db.insert(user).values({
    id: buyer,
    name: "Comprador de prueba",
    email: buyer + "@example.invalid",
    role: "buyer",
  });
  const tender = await publish(buyer, null);
  await db.insert(offers).values({
    tenderId: tender.id,
    ownerId: account.id,
    schemaVersion: OFFER_SCHEMA_VERSION,
    conversationId: chat.id,
  });
  return { chat: chat.id, name: tender.name };
}

function bounds(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, bottom, left, right, height } =
      element.getBoundingClientRect();
    return { top, bottom, left, right, height };
  });
}

async function fitsHeader(page: Page, width: number, name: string) {
  const call = page.getByRole("banner").getByRole("button", { name });
  await expect(call.locator("canvas")).toBeVisible();
  const box = await bounds(call);
  expect(box.height).toBeGreaterThanOrEqual(width < 700 ? 44 : 32);
  expect(box.right).toBeLessThanOrEqual(width);
  expect(Math.abs((box.left + box.right) / 2 - width / 2)).toBeLessThan(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
  return call;
}

for (const { role, agent } of roles)
  for (const width of [390, 1440])
    test.describe(`${agent} header voice ${width}`, () => {
      test.use({ viewport: { width, height: 850 } });
      const name = "Hablar con " + agent;

      test("calls from the conversation header and keeps the unsent message", async ({
        page,
      }) => {
        await signUp(page, role);
        await newChat(page);
        const requests = await voiceToken(page);
        const message = page.getByLabel("Mensaje");
        await expect(message).toBeEnabled();
        await message.fill("¿Cuándo cierra la licitación?");
        const header = page.getByRole("banner");
        const call = await fitsHeader(page, width, name);

        await call.click();
        const alert = header.getByRole("alert");
        await expect(alert).toContainText(
          `La voz de ${agent} no está disponible`,
        );
        const bar = await bounds(header);
        const notice = await bounds(alert);
        const composer = await bounds(message);
        expect(notice.top).toBeGreaterThanOrEqual(bar.bottom);
        expect(notice.left).toBeGreaterThanOrEqual(0);
        expect(notice.right).toBeLessThanOrEqual(width);
        expect(notice.bottom).toBeLessThan(composer.top);
        expect(page.context().pages()).toHaveLength(1);
        await expect(message).toHaveValue("¿Cuándo cierra la licitación?");

        await header.getByRole("button", { name: "Cerrar aviso" }).click();
        await expect(alert).toHaveCount(0);
        await call.click();
        await expect(alert).toBeVisible();
        expect(requests).toEqual([agent.toLowerCase(), agent.toLowerCase()]);

        await openAccount(page);
        await expect(
          page.getByRole("button", { name: "Cerrar cuenta" }),
        ).toBeVisible();
        await expect(
          page.getByRole("link", { name: /Hablar con/ }),
        ).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(message).toHaveValue("¿Cuándo cierra la licitación?");
      });

      test("keeps voice out of the tender list", async ({ page }) => {
        await listingFor(role, await signUp(page, role));
        await page.goto("/chat");
        await expect(
          page.getByRole("heading", { name: "Mis licitaciones" }),
        ).toBeVisible();
        await expect(page.getByRole("button", { name })).toHaveCount(0);
      });
    });

for (const { role, agent } of roles)
  test(`the ${agent} header starts and cancels a call when storage is blocked`, async ({
    page,
  }) => {
    await signUp(page, role);
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("Storage unavailable", "SecurityError");
        },
      });
    });
    await newChat(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await voiceToken(page, async (route) => {
      await held;
      await route.fulfill({ status: 503 }).catch(() => {});
    });
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    const header = page.getByRole("banner");
    const status = header.getByRole("status");
    const call = header.getByRole("button", { name: "Hablar con " + agent });

    await call.press("Enter");
    await expect(status).toHaveText("Conectando…");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await header.getByRole("button", { name: "Cancelar" }).click();
    await expect(call).toBeEnabled();
    await expect(status).toHaveText("");
    release();
    await expect(header.getByRole("alert")).toHaveCount(0);
  });

test("a refused buyer is asked for a buyer account", async ({ page }) => {
  await signUp(page, "Comprador");
  await newChat(page);
  await voiceToken(page, (route) => route.fulfill({ status: 403 }));
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  const header = page.getByRole("banner");

  await header.getByRole("button", { name: "Hablar con KAI" }).click();
  await expect(header.getByRole("alert")).toContainText(
    "Inicia sesión con una cuenta de Comprador para hablar con KAI.",
  );
});

test.describe("Mini in an open conversation", () => {
  for (const { role, agent } of roles) {
    test(
      agent + " knows the open tender before the first voice question",
      async ({ page }) => {
        const { chat, name } = await listingFor(role, await signUp(page, role));
        const mini = await fakeMini(page);
        await page.goto("/chat?id=" + chat);
        await page.getByRole("button", { name: "Hablar con " + agent }).click();
        await expect.poll(() => mini.contexts.join(" ")).toContain(name);
        expect(mini.contexts.join(" ")).not.toContain(chat);
        expect(mini.messages).toEqual([]);
      },
    );
  }

  test("KAI recognizes a registered previous tender before the new draft has a name", async ({
    page,
  }) => {
    const email = await signUp(page, "Comprador");
    const [buyer] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email));
    const [chat] = await db
      .insert(conversations)
      .values({ userId: buyer.id, title: "Mensaje privado del comprador" })
      .returning();
    const [reference] = referenceTenders;
    await db.insert(tenders).values({
      ownerId: buyer.id,
      conversationId: chat.id,
      schemaVersion: TENDER_SCHEMA_VERSION,
      need: {
        previousTender: reference.code,
        changes: [],
        guided: true,
        work: startWork(),
      },
    });
    const mini = await fakeMini(page);
    await page.goto("/chat?id=" + chat.id);
    await page.getByRole("button", { name: "Hablar con KAI" }).click();
    await expect.poll(() => mini.contexts.join(" ")).toContain(reference.code);
    const context = mini.contexts.join(" ");
    expect(context).toMatch(/anterior/i);
    expect(context).toMatch(/limpieza de quebradas/i);
    expect(context).not.toContain("Mensaje privado");
    expect(mini.messages).toEqual([]);
  });
});
