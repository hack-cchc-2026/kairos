import { expect, test, type Page } from "@playwright/test";
import { storedText } from "./document-editor";
import { signUp } from "./sign-up";
import { newChat, openTab, showConversation } from "./workspace";

const failure = "No se pudo cargar Univer Docs";

async function failUniverDownload(page: Page) {
  await page.route("**/_next/static/chunks/**", async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("@univerjs")) return route.abort();
    return route.fulfill({ response });
  });
}

async function send(page: Page, text: string) {
  await showConversation(page);
  await page.getByLabel("Mensaje").fill(text);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByLabel("Mensaje")).toHaveValue("", { timeout: 20000 });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("a failed Univer download keeps the saved Borrador and the workspace", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  await newChat(page);
  await failUniverDownload(page);
  await page.getByLabel("Mensaje").fill("Prepará un borrador");
  await page.locator("input[type=file]").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Sala Norte"),
  });
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Borrador de prueba guardado.")).toBeVisible();
  await openTab(page, "Borrador");

  const panel = page.getByRole("tabpanel", { name: "Borrador" });
  await expect(panel.getByRole("alert")).toContainText(failure, {
    timeout: 15000,
  });
  await expect(panel.getByRole("alert")).toContainText("recarga la página");
  await expect(page.locator("textarea:not([aria-label=Mensaje])")).toHaveCount(
    0,
  );
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  await expect(page.getByRole("tab", { name: "Borrador" })).toBeVisible();
  expect(await storedText(page)).toBe("Sala Norte");
});

test("a failed Univer download keeps the form around a clause", async ({
  page,
}) => {
  test.setTimeout(90000);
  const code = "121-4-LR25";
  const clause =
    "Este proceso se regirá por el D.S. 250 de 2004 del Ministerio de Hacienda.";
  const file = (name: string, body: string) => ({
    name: name + ".txt",
    mimeType: "text/plain",
    buffer: Buffer.from(code + "\n" + body),
  });
  await signUp(page, "Comprador");
  await newChat(page);
  await send(
    page,
    "Prepara una versión editable de la limpieza de quebradas " + code,
  );
  await page
    .locator("input[type=file]")
    .setInputFiles([
      file("Bases administrativas", clause),
      file("Bases técnicas", "Frecuencia mensual."),
      file("Anexo", "Tramo A | 200 m\nTramo B | 450 m"),
    ]);
  await send(page, "Mantención preventiva");
  await openTab(page, "Ficha");
  const passage = (text: string) =>
    page.locator('[data-slot="field"]').filter({ hasText: text });
  const administrative = passage(clause);
  const technical = passage("Frecuencia mensual.");
  await expect(administrative).toHaveCount(1);
  await failUniverDownload(page);

  await administrative.getByRole("button", { name: /^Editar/ }).click();
  await expect(administrative.getByRole("alert")).toContainText(failure, {
    timeout: 15000,
  });
  await expect(page.locator("textarea:not([aria-label=Mensaje])")).toHaveCount(
    0,
  );
  await expect(
    technical.getByRole("button", { name: /^Editar/ }),
  ).toBeVisible();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();

  await administrative.getByRole("button", { name: /^Cerrar editor/ }).click();
  await expect(administrative.getByRole("alert")).toHaveCount(0);
  await expect(administrative.getByText(clause, { exact: true })).toBeVisible();
});
