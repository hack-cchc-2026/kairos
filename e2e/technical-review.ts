import { test, expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { tenders } from "../src/server/schema";
import { seedTechnical } from "../tests/technical-setup";
import {
  scope,
  correction,
  disposal,
  extension,
} from "../tests/technical-fixture";
import { signUp } from "./sign-up";
import { openDocument, showConversation, tab } from "./workspace";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function propose(page: Page, id: string, words: string) {
  const saved = page.getByText(/Propuesta guardada/);
  const previous = await saved.count();
  await showConversation(page);
  await page
    .getByLabel("Mensaje")
    .fill("Actualizar Bases técnicas " + id + ": " + words);
  await button(page, "Enviar").click();
  await expect(saved).toHaveCount(previous + 1);
  await expect(tab(page, "Ficha")).toBeEnabled();
}
// The review opens from the Bases técnicas, which wait in the tree.
async function open(page: Page) {
  await openDocument(page, "Bases técnicas");
  await page.evaluate(() =>
    document.documentElement.classList.toggle(
      "dark",
      matchMedia("(prefers-color-scheme: dark)").matches,
    ),
  );
  await button(page, "Revisar Bases técnicas").click();
  // The document and the header also name the Bases técnicas.
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Bases técnicas" }),
  ).toBeVisible();
}
for (const width of [390, 1440])
  for (const colorScheme of ["dark", "light"] as const) {
    test.describe("Univer Docs " + width + " " + colorScheme, () => {
      test.use({
        viewport: { width, height: 850 },
        colorScheme,
        hasTouch: true,
      });
      test("K11 preserves decisions and verified references on the same Licitación", async ({
        page,
        baseURL,
      }) => {
        test.setTimeout(90000);
        if (!baseURL) throw new Error("Missing demo origin");
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const external: string[] = [];
        await page.route(/^https?:/, async (route) => {
          const url = new URL(route.request().url());
          if (url.origin === new URL(baseURL).origin) return route.continue();
          external.push(url.origin);
          await route.abort();
        });
        const email = await signUp(page, "Comprador");
        const [account] = await db
          .select()
          .from(user)
          .where(eq(user.email, email));
        const { conversation, row } = await seedTechnical(account.id);
        await page.goto("/chat?id=" + conversation.id);
        await propose(page, "t1", extension);
        await open(page);
        const first = button(page, "Requerimiento");
        const second = button(page, "Anterior.pdf · pág. 2");
        const viewer = page.getByRole("tooltip");
        await expect(first).toBeVisible();
        await expect(viewer).toHaveCount(0);
        await first.hover();
        await expect(viewer.locator("mark")).toHaveText(scope);
        await viewer.hover();
        await expect(viewer).toBeVisible();
        await second.hover();
        await expect(viewer.locator("mark")).toHaveText(disposal);
        await page.getByRole("heading", { name: "Bases técnicas" }).hover();
        await expect(viewer).toHaveCount(0);
        await button(page, "Anterior.pdf · pág. 1").focus();
        await expect(viewer.locator("mark")).toHaveText(extension);
        await first.focus();
        await expect(viewer.locator("mark")).toHaveText(scope);
        await page.keyboard.press("Escape");
        await expect(viewer).toHaveCount(0);
        await second.tap();
        await expect(viewer.locator("mark")).toHaveText(disposal);
        await page.keyboard.press("Escape");
        await expect(
          page.getByText("Sin fuente disponible").first(),
        ).toBeVisible();
        const editor = page.getByRole("region", { name: "Editor de cláusula" });
        await expect(editor.locator("canvas").first()).toBeVisible({
          timeout: 20000,
        });
        await button(page, "Alcance").click();
        if (width === 390) await expect(editor).toBeInViewport();
        await editor.click({ position: { x: 65, y: 48 } });
        for (let i = 0; i < scope.length; i++)
          await page.keyboard.press("ArrowRight");
        await page.keyboard.type(correction);
        await first.hover();
        await expect(viewer.locator("mark")).toHaveText(scope);
        await button(page, "Rechazar propuesta").click();
        await button(page, "Guardar cambios").click();
        await expect(page.getByText("Cambios guardados.")).toBeVisible();
        await button(page, "Cerrar revisión").click();
        await expect(button(page, "Revisar Bases técnicas")).toBeFocused();
        await page.reload();
        await open(page);
        // The Bases técnicas behind the dialog show the same saved text.
        await expect(
          page
            .getByRole("dialog")
            .getByText(scope + correction, { exact: true }),
        ).toBeVisible();
        await expect(
          page
            .getByRole("paragraph")
            .filter({ hasText: "Propuesta rechazada" }),
        ).toBeVisible();
        await first.hover();
        await expect(viewer.locator("mark")).toHaveText(scope);
        await second.hover();
        await expect(viewer.locator("mark")).toHaveText(disposal);
        await button(page, "Cerrar revisión").click();
        await propose(page, "t2", "Registrar cada retiro.");
        await open(page);
        await button(page, "Retiro").click();
        await expect(editor.locator("canvas").first()).toBeVisible();
        await button(page, "Aceptar propuesta").click();
        await button(page, "Guardar cambios").click();
        await expect(page.getByText("Cambios guardados.")).toBeVisible();
        const [saved] = await db
          .select()
          .from(tenders)
          .where(eq(tenders.id, row.id));
        expect(saved.data.bases?.technical.map((c) => c.text)).toEqual([
          scope + correction,
          "Registrar cada retiro.",
          "Registrar el retiro.",
        ]);
        expect(saved.data.previousTender).toEqual(row.data.previousTender);
        expect(saved.data.sources).toEqual(row.data.sources);
        expect(external).toEqual([]);
        expect(errors).toEqual([]);
      });
    });
  }
