import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./sign-up";
import { newChat, openDocument } from "./workspace";
import {
  borrador,
  storedText,
  storedDocument,
  draftFrom,
  openBorrador,
  replaceText,
  selectAll,
  toolbarButton,
} from "./document-editor";

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

async function toggleThemes(page: Page, dark: boolean) {
  const editor = borrador(page);
  const theme = dark ? "Modo claro" : "Modo oscuro";
  await page.getByRole("button", { name: theme }).click();
  await expect(editor.locator(".univer-dark")).toHaveCount(dark ? 0 : 1);
  await page
    .getByRole("button", { name: dark ? "Modo oscuro" : "Modo claro" })
    .click();
  await expect(editor.locator(".univer-dark")).toHaveCount(dark ? 1 : 0);
}

for (const screen of [
  { name: "desktop, light", width: 1440, height: 900, dark: false },
  { name: "phone, dark", width: 390, height: 844, dark: true },
]) {
  test(`Univer fills the tab and autosaves text and styles (${screen.name})`, async ({
    page,
    context,
    baseURL,
  }) => {
    const errors = watch(page);
    if (screen.dark && baseURL)
      await context.addCookies([
        { name: "theme", value: "dark", url: baseURL },
      ]);
    await page.setViewportSize(screen);
    await signUp(page, "Comprador");
    await newChat(page);
    await draftFrom(page, "Sala Norte");
    const editor = borrador(page);
    await expect(editor.locator(".univer-dark")).toHaveCount(
      screen.dark ? 1 : 0,
    );
    await expect(
      page.locator("textarea:not([aria-label=Mensaje])"),
    ).toHaveCount(0);
    const panel = page.getByRole("tabpanel", { name: "Borrador" });
    await expect(panel.getByLabel("Título", { exact: true })).toHaveCount(0);
    await expect(
      panel.getByRole("button", {
        name: /^(Guardar|Descartar|Descargar TXT)$/,
      }),
    ).toHaveCount(0);
    expect(await editor.boundingBox()).toEqual(await panel.boundingBox());
    expect(await storedText(page)).toBe("Sala Norte");
    const { title, documentId } = await storedDocument(page);
    const canvas = await editor.locator("canvas").first().elementHandle();

    await toggleThemes(page, screen.dark);
    await replaceText(page, "Sala Sur");
    await page.keyboard.press("ControlOrMeta+a");
    await (await toolbarButton(page, "Negrita")).click();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Mensaje")).toBeDisabled();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(screen.width);
    await expect.poll(() => storedText(page)).toBe("Sala Sur");
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
    await page.reload();
    await openBorrador(page);
    expect(await storedText(page)).toBe("Sala Sur");
    expect(await storedDocument(page)).toMatchObject({ title, documentId });
    await selectAll(page);
    await expect(await toolbarButton(page, "Negrita")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    expect(errors).toEqual([]);
  });
}

test("a failed autosave keeps edits until a retry and isolates conversations", async ({
  page,
}) => {
  test.slow();
  const errors = watch(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signUp(page, "Comprador");
  await newChat(page);
  await draftFrom(page, "Sala Norte");
  const first = page.url();

  // The toolbar offers only what a saved Borrador keeps.
  const editor = borrador(page);
  const offered = async (tab: string) => {
    await editor.getByRole("tab", { name: tab }).click();
    return editor
      .getByRole("toolbar", { name: tab })
      .locator("[aria-label]")
      .evaluateAll((items) => items.map((i) => i.getAttribute("aria-label")));
  };
  const insert = await offered("Insertar");
  expect(insert).toContain("Emojis");
  expect(insert).not.toContain("Tabla");
  expect(insert).not.toContain("Línea horizontal");
  const view = await offered("Vista");
  expect(view).toContain("Zoom");
  expect(view).not.toContain("Configuración de página");
  await editor.getByRole("tab", { name: "Inicio" }).click();

  const panel = page.getByRole("tabpanel", { name: "Borrador" });
  await page.route("**/artifacts/*/revisions", (route) =>
    route.fulfill({
      status: 409,
      json: {
        message: "La versión cambió. Conservá tu texto antes de recargar.",
      },
    }),
  );
  await replaceText(page, "Sala Este");
  await expect(panel.getByRole("alert")).toContainText("La versión cambió");
  await expect(page.getByLabel("Mensaje")).toBeDisabled();
  expect(await storedText(page)).toBe("Sala Norte");
  await page.unroute("**/artifacts/*/revisions");
  await panel.getByRole("button", { name: "Reintentar" }).click();
  await expect.poll(() => storedText(page)).toBe("Sala Este");
  await expect(panel.getByRole("alert")).toHaveCount(0);

  await page.getByRole("button", { name: "Cerrar Borrador" }).click();
  await expect(borrador(page)).toHaveCount(0);
  await openDocument(page, "Borrador");
  await expect(
    borrador(page).getByRole("toolbar", { name: "Inicio" }),
  ).toBeVisible({ timeout: 15_000 });
  expect(await storedText(page)).toBe("Sala Este");

  await newChat(page);
  await draftFrom(page, "Bodega Sur");
  expect(await storedText(page)).toBe("Bodega Sur");
  await page.goto(first);
  await openBorrador(page);
  expect(await storedText(page)).toBe("Sala Este");
  expect(errors).toEqual([]);
});

test("Bob creates an editable document without a tender", async ({ page }) => {
  await signUp(page, "Proveedor");
  await newChat(page);
  await page.getByLabel("Mensaje").fill("Genera un documento editable");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Borrador de prueba guardado.")).toBeVisible();
  await openBorrador(page);
  await replaceText(page, "Acta del proveedor");
  await expect.poll(() => storedText(page)).toBe("Acta del proveedor");
});

test("the agent and the person take turns editing the same document", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  await newChat(page);
  await draftFrom(page, "Sala Norte");
  const canvas = borrador(page).locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Univer Docs has no canvas.");
  const release = Promise.withResolvers<void>();
  await page.route("**/turns", async (route) => {
    await release.promise;
    await route.continue();
  });
  const sending = page.waitForRequest("**/turns");
  await page.getByLabel("Mensaje").fill("Documento editable");
  await page.getByRole("button", { name: "Enviar" }).click();
  await sending;
  try {
    await page.mouse.click(box.x + box.width / 2, box.y + 60);
    await page.keyboard.type("abc");
    await expect(page.locator('[contenteditable="true"]:focus')).toHaveCount(0);
  } finally {
    release.resolve();
  }
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  await expect
    .poll(() => storedText(page))
    .toBe("Sala Norte\nDocumento editable");
  await selectAll(page);
  await page.keyboard.type("Sala Sur");
  await expect
    .poll(() => storedText(page))
    .toBe("Sala Sur\nDocumento editable");
});

test("an older server response cannot open a blank editor over a saved document", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  await newChat(page);
  await page.route("**/api/conversations/*", (route) =>
    route.fulfill({
      json: {
        title: "Minuta",
        summary: "",
        files: [],
        messages: [],
        status: null,
        tender: null,
        artifact: {
          documentId: crypto.randomUUID(),
          author: "assistant",
          createdAt: new Date().toISOString(),
          revision: 1,
          title: "Minuta",
          body: "Decisiones",
        },
      },
    }),
  );
  await page.getByLabel("Mensaje").fill("Genera un documento editable");
  await page.getByRole("button", { name: "Enviar" }).click();
  const panel = page.getByRole("tabpanel", { name: "Borrador" });
  await expect(panel.getByRole("alert")).toContainText("Vuelve a cargar");
  await expect(borrador(page)).toHaveCount(0);
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
});
