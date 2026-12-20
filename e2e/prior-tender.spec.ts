import { expect, test, type Page } from "@playwright/test";
import { pdf } from "../tests/pdf.mjs";
import { signUp } from "./sign-up";
import {
  newChat,
  openAccount,
  openDocument,
  openTab,
  showConversation,
} from "./workspace";
import { writeDocument } from "./document-field";

const previous = "2345-96-LR26";
const editor = (name: string) =>
  process.env.OBJECT_STORAGE_PROVIDER === "s3" ? "Editar " + name : name;
const request =
  "Prepara una nueva licitación con base a la anterior de limpieza de quebradas, con anexos editables";
const file = (name: string, page: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: pdf([previous + " Limpieza de quebradas.", page]),
});

const archive = {
  name: "Archivo.pdf",
  mimeType: "application/pdf",
  buffer: pdf(
    ["A. BASES ADMINISTRATIVAS", "ANEXO Nº3-A"].map((heading, i) =>
      [
        "EDA / " + previous + " - ANTECEDENTE HISTÓRICO",
        "Bases visadas. Página " + (i + 1) + " del original",
        "Archivo.pdf",
        String(i + 1),
        heading,
        "Limpieza de quebradas",
      ].join("\n"),
    ),
  ),
};

async function send(page: Page, text: string) {
  await showConversation(page);
  const message = page.getByLabel("Mensaje");
  await message.fill(text);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(message).toHaveValue("");
  await expect(message).toBeEnabled();
}

for (const width of [390, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(
      "keeps the registered objective after a scope change at " +
        width +
        " in " +
        colorScheme,
      async ({ page }) => {
        await page.setViewportSize({ width, height: 840 });
        await page.emulateMedia({ colorScheme });
        await signUp(page, "Comprador");
        await newChat(page);
        const objective = "Evitar desbordes durante las lluvias.";
        const document = file(
          "Bases-" + previous + ".pdf",
          "Objetivo: «" +
            objective +
            "». Alcance: «Limpieza y retiro de árboles».",
        );
        await page.locator("input[type=file]").setInputFiles(document);
        await send(page, "Reconstruye la licitación " + previous);
        await page.goto("/chat");
        await openAccount(page);
        await page
          .getByRole("button", { name: "Nueva licitación", exact: true })
          .click();
        await page
          .getByRole("button", { name: /Crear a partir de existente/ })
          .click();
        await page
          .getByRole("button", { name: /2345-96-LR26 · 1 documento/ })
          .click();
        await showConversation(page);
        const reply = page.getByRole("group", { name: "KAI", exact: true });
        await expect(reply).toContainText(
          "¿Qué te gustaría modificar en la nueva licitación?",
        );
        await expect(reply).not.toContainText("¿Qué objetivo");
        await send(
          page,
          "Mantén la limpieza del cauce, pero esta vez excluye el retiro de árboles",
        );
        await page.reload();
        await openTab(page, "Ficha");
        const rows = page.locator("dl > div");
        const saved = rows.filter({ hasText: "Objetivo" });
        await expect(saved).toContainText(objective);
        await expect(
          saved.getByRole("button", { name: /pág. 2/ }),
        ).toBeVisible();
        await expect(rows.filter({ hasText: "Alcance" })).toContainText(
          "Limpieza del cauce",
        );
        await expect(page.getByLabel("Objetivo", { exact: true })).toHaveCount(
          0,
        );
      },
    );

    test(
      "reuses and edits a previous annex at " + width + " in " + colorScheme,
      async ({ page }) => {
        test.setTimeout(80000);
        await page.setViewportSize({ width, height: 840 });
        await page.emulateMedia({ colorScheme });
        await signUp(page, "Comprador");
        await newChat(page);
        await page
          .locator("input[type=file]")
          .setInputFiles([
            file("Bases administrativas.pdf", "Plazo de doce meses."),
            file("Anexo 3.pdf", "Visita a terreno el 05-03-2025."),
            archive,
          ]);
        await send(page, "Reconstruye la licitación " + previous);
        await newChat(page);
        await send(page, request);
        await expect(
          page.getByText(/Recuperé 3 documentos editables/),
        ).toBeVisible();
        await openDocument(page, "Anexo 3-A");
        const select = page.getByRole("combobox", {
          name: "Página",
          exact: true,
        });
        await expect(select).toHaveValue("2");
        await expect(page.getByText("Original · ANEXO Nº3-A")).toBeVisible();
        await openDocument(page, editor("Anexo 3.pdf"));
        await select.selectOption("2");
        await writeDocument(
          page,
          "Línea 1 · pág. 2",
          "Nueva fecha por confirmar.",
        );
        await expect(select).toBeDisabled();
        await page
          .getByRole("button", { name: "Guardar cambios", exact: true })
          .click();
        await expect(select).toBeEnabled();
        await page.reload();
        await openDocument(page, editor("Anexo 3.pdf"));
        await select.selectOption("2");
        await expect(
          page.getByText("Nueva fecha por confirmar.", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByText("Original · Visita a terreno el 05-03-2025."),
        ).toBeVisible();
        await openDocument(page, editor("Bases administrativas.pdf"));
        await select.selectOption("2");
        await expect(
          page.getByText("Plazo de doce meses.", { exact: true }),
        ).toBeVisible();
      },
    );
  }
}

test("the original PDF opens from a reused tender after reload", async ({
  page,
  browser,
}) => {
  test.skip(
    process.env.OBJECT_STORAGE_PROVIDER !== "s3" ||
      process.env.AGENT_MODE !== "demo",
    "Needs a private test bucket and demo mode",
  );
  const bases = file("Bases visadas.pdf", "Plazo de doce meses.");
  await signUp(page, "Comprador");
  await newChat(page);
  await page.locator("input[type=file]").setInputFiles(bases);
  await send(page, "Reconstruye la licitación " + previous);
  await expect(
    page.getByRole("link", { name: "Ver original de " + bases.name }),
  ).toBeVisible();

  await newChat(page);
  await send(page, request);
  await expect(page.getByText(/Recuperé 1 documento editable/)).toBeVisible();
  await page.reload();
  await openDocument(page, bases.name);
  const viewer = page.getByTitle("PDF original: " + bases.name);
  await expect(viewer).toBeInViewport();
  const src = await viewer.getAttribute("src");
  if (!src) throw new Error("Missing PDF source");
  const url = new URL(src, page.url()).href;
  const original = await page.request.get(url);
  expect(original.status()).toBe(200);
  expect(original.headers()["content-type"]).toBe("application/pdf");
  expect(await original.body()).toEqual(bases.buffer);

  await send(page, "Prepara un documento editable");
  await page
    .getByRole("group", { name: "KAI", exact: true })
    .getByRole("button", { name: bases.name + " · pág. 1", exact: true })
    .click();
  const citation = page.getByRole("dialog").getByRole("link", {
    name: "Ver en el PDF original",
  });
  await expect(citation).toHaveAttribute(
    "href",
    new URL(url).pathname + "#page=1",
  );

  const other = await browser.newPage({ baseURL: new URL(url).origin });
  try {
    await signUp(other, "Comprador");
    expect((await other.request.get(url)).status()).toBe(404);
  } finally {
    await other.close();
  }
});
