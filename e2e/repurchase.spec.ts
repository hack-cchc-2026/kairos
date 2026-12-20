import { test, expect, type Page } from "@playwright/test";
import { writeDocument } from "./document-field";
import { signUp } from "./sign-up";
import { newChat, openTab, showConversation } from "./workspace";
const code = "121-4-LR25";
const clause =
  "Este proceso se regirá por el D.S. 250 de 2004 del Ministerio de Hacienda.";
const file = (name: string, body: string) => ({
  name: name + ".txt",
  mimeType: "text/plain",
  buffer: Buffer.from(code + "\n" + body),
});
async function send(page: Page, text: string) {
  await showConversation(page);
  await page.getByLabel("Mensaje").fill(text);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByLabel("Mensaje")).toHaveValue("", { timeout: 20000 });
}
for (const width of [390, 1440])
  for (const colorScheme of ["light", "dark"] as const) {
    test(
      "K2 analyst and KAI keep the same draft after reprocessing at " +
        width +
        " " +
        colorScheme,
      async ({ page, context }) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width, height: 840 });
        await page.emulateMedia({ colorScheme });
        await signUp(page, "Comprador");
        await newChat(page);
        await send(
          page,
          "Prepara una versión editable de la limpieza de quebradas " + code,
        );
        const chat = page.url();
        await page
          .locator("input[type=file]")
          .setInputFiles([
            file("Bases administrativas", clause),
            file("Bases técnicas", "Frecuencia mensual."),
            file("Anexo", "Tramo A | 200 m\nTramo B | 450 m"),
          ]);
        await send(page, "Mantención preventiva");
        const report = await context.newPage();
        await report.setContent("<p>999-2-LP25. Texto ajeno.</p>");
        await page.locator("input[type=file]").setInputFiles({
          name: "ajeno.pdf",
          mimeType: "application/pdf",
          buffer: await report.pdf(),
        });
        await report.close();
        await send(page, "Revisa este archivo");
        await openTab(page, "Ficha");
        await expect(
          page.getByRole("tabpanel").getByText(/ajeno.pdf · archivo apartado/),
        ).toBeVisible();
        await expect(page.getByText(/Texto ajeno/)).toHaveCount(0);
        await expect(page.getByRole("table")).toHaveCount(1);
        const passage = (text: string) =>
          page.locator('[data-slot="field"]').filter({ hasText: text });
        const administrative = passage(clause);
        const technical = passage("Frecuencia mensual.");
        const editors = page.getByRole("region", {
          name: /Texto del borrador/,
        });
        const message = page.getByLabel("Mensaje");
        const typing = page.locator('[contenteditable="true"]');
        await administrative.getByRole("button", { name: /^Editar/ }).click();
        await expect(administrative.locator(typing)).toBeFocused({
          timeout: 20000,
        });
        await page.keyboard.type(" Borrador.");
        await expect(message).toBeDisabled();
        await page.route(
          "**/api/conversations/*/review",
          (route) =>
            route.request().method() === "PUT"
              ? route.fulfill({
                  status: 503,
                  json: { message: "Servicio no disponible." },
                })
              : route.fallback(),
          { times: 1 },
        );
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(
          page.getByRole("alert").filter({ hasText: "Servicio no disponible" }),
        ).toBeVisible();
        await expect(administrative.locator(typing)).toBeFocused({
          timeout: 20000,
        });
        await expect(administrative.locator("canvas")).toBeVisible();
        await page.keyboard.type(" Revisado.");
        await technical.getByRole("button", { name: /^Editar/ }).click();
        await expect(editors).toHaveCount(1);
        await expect(
          administrative.getByText(clause + " Borrador. Revisado.", {
            exact: true,
          }),
        ).toBeVisible();
        await expect(technical.locator(typing)).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(editors).toHaveCount(0);
        await page.getByRole("button", { name: "Descartar cambios" }).click();
        await expect(
          administrative.getByText(clause, { exact: true }),
        ).toBeVisible();
        await expect(message).toBeEnabled();
        await writeDocument(
          page,
          "Texto del borrador · pág. 1",
          "Frecuencia quincenal.",
          technical,
        );
        await expect(message).toBeDisabled();
        const finalReview = page.getByRole("link", { name: "Revisión final" });
        await expect(finalReview).toHaveCount(0);
        await page.getByRole("button", { name: "Rechazar propuesta" }).click();
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(finalReview).toBeVisible();
        await expect(message).toBeEnabled();
        await send(page, "Pasa el tramo B de 450 a 460 m");
        await page.reload();
        await send(page, "Reprocesa los antecedentes");
        await openTab(page, "Ficha");
        await expect(page).toHaveURL(chat);
        await expect(page.getByText(clause, { exact: true })).toBeVisible();
        await expect(page.getByText("Propuesta rechazada")).toHaveCount(1);
        await expect(
          page.getByText("Frecuencia quincenal.", { exact: true }),
        ).toHaveCount(1);
        await expect(page.getByLabel("Tramo A en metros")).toHaveValue("200");
        await expect(page.getByLabel("Tramo B en metros")).toHaveValue("460");
        await expect(
          page.getByText("Tramo B | 450 m", { exact: true }),
        ).toBeVisible();
      },
    );
  }
