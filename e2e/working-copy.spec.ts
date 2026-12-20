import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { registerPublications } from "../src/server/register-publications";
import { importedFiles } from "../tests/published-import";
import { pdf } from "../tests/pdf.mjs";
import { bodyFromText, plainText } from "../src/shared/univer";
import { workingCopyBody } from "../src/shared/working-copy";
import { z } from "zod";
import { signUp } from "./sign-up";
import { openDocument } from "./workspace";

test.beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

async function openImport(page: Page) {
  const email = await signUp(page, "Proveedor");
  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  const manifest = await importedFiles(account.id);
  await registerPublications(manifest);
  const original = pdf(
    Array.from({ length: 62 }, (_, i) => "Texto de la página " + (i + 1)),
  );
  await page.route(
    "**/originals/" + manifest.documents[0].attachmentId + "/view",
    (route) =>
      route.fulfill({ contentType: "application/pdf", body: original }),
  );
  await page.goto("/chat?id=" + manifest.conversationId);
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  return manifest;
}

const stored = z.object({ revision: z.int(), document: workingCopyBody });

async function openEditor(page: Page, title: string) {
  await openDocument(page, title);
  const editor = page.getByRole("region", { name: "Editor de " + title });
  await expect(editor.getByRole("toolbar", { name: "Inicio" })).toBeVisible({
    timeout: 30000,
  });
  const panel = page.getByRole("tabpanel", { name: title });
  await expect(panel.locator("form,select#working-copy-page")).toHaveCount(0);
  await expect(
    panel.getByRole("button", {
      name: /Guardar página|Descartar cambios|Página siguiente/,
    }),
  ).toHaveCount(0);
  expect(await editor.boundingBox()).toEqual(await panel.boundingBox());
  const canvas = editor.locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Missing Univer canvas.");
  await canvas.click({ position: { x: box.width / 2, y: 60 } });
  await expect(editor.locator('[contenteditable="true"]')).toBeFocused();
}

for (const width of [1440, 390]) {
  test(
    "the original opens as a PDF and both copies autosave in Univer at " +
      width,
    async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: 900 });
      const { conversationId, documents } = await openImport(page);
      const [bases, word] = documents;
      const viewer = page.getByTitle("PDF original: Bases");
      await expect(viewer).toBeInViewport();
      await expect(viewer).toHaveAttribute(
        "src",
        new RegExp(bases.attachmentId + "/view#page=1&"),
      );
      await expect(
        page
          .getByRole("tabpanel", { name: "Bases", exact: true })
          .locator("button,form,select"),
      ).toHaveCount(0);
      const read = async (id: string) => {
        const r = await page.request.get(
          "/api/conversations/" + conversationId + "/working-copies/" + id,
        );
        return stored.parse(await r.json());
      };
      await openEditor(page, word.title);
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Empresa del valle");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("ControlOrMeta+b");
      await expect
        .poll(async () =>
          (await read(word.attachmentId)).document.textRuns.some(
            (run) => run.ts?.bl === 1,
          ),
        )
        .toBe(true);
      await expect(page.getByLabel("Mensaje")).toBeEnabled();
      await page.reload();
      await openEditor(page, word.title);
      const saved = await read(word.attachmentId);
      expect(plainText(saved.document)).toBe(
        "Empresa del valle\n\nAnexo 3A. Precios unitarios",
      );
      expect(saved.document.textRuns[0].ts?.bl).toBe(1);
      await page.getByRole("button", { name: "Modo oscuro" }).click();
      await openEditor(page, bases.title);
      await page.keyboard.type("Revisado");
      await expect
        .poll(async () => (await read(bases.attachmentId)).revision, {
          timeout: 20000,
        })
        .toBeGreaterThan(0);
      const long = plainText((await read(bases.attachmentId)).document);
      expect(long.length).toBeGreaterThan(60000);
      expect(long).toContain("Revisado");
      expect(long).toContain("Texto de la página 62");
      await expect(page.getByLabel("Mensaje")).toBeEnabled();
      expect(await read(word.attachmentId)).toEqual(saved);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await openDocument(page, "Oferta");
      for (const name of ["Anexos", "Oferta técnica", "Oferta económica"])
        await expect(
          page.getByRole("heading", { name, exact: true }),
        ).toBeVisible();
    },
  );
}
test("the activity citation reopens the cited page in the published tab", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const {
    documents: [pdf, word],
  } = await openImport(page);
  const tree = page.getByRole("complementary", { name: "Plan y documentos" });
  const folder = tree.getByRole("button", { name: "Documentos publicados" });
  await folder.click();
  for (const { title } of [pdf, word])
    await expect(tree.getByRole("button", { name: title })).toBeHidden();
  await expect(
    tree.getByRole("button", { name: "Respaldo de la empresa.pdf" }),
  ).toBeVisible();
  await folder.click();
  await openDocument(page, pdf.title);
  await expect(
    page.getByRole("region", { name: "Editor de " + pdf.title }),
  ).toBeVisible({ timeout: 30000 });
  await tree.getByRole("button", { name: /Actividad/ }).click();
  await page.getByRole("button", { name: pdf.title + " · Página 12" }).click();
  await expect(page.getByTitle("PDF original: " + pdf.title)).toHaveAttribute(
    "src",
    /view#page=12&/,
  );
  await expect(page.getByRole("tab", { name: pdf.title })).toHaveCount(1);
});

test("a competing autosave leaves the supplier's editor open and the saved copy intact", async ({
  page,
}) => {
  test.setTimeout(60000);
  const {
    conversationId,
    documents: [, word],
  } = await openImport(page);
  await openEditor(page, word.title);
  const url =
    "/api/conversations/" +
    conversationId +
    "/working-copies/" +
    word.attachmentId;
  const other = bodyFromText("Otra sesión ya completó los anexos.");
  const saved = await page.request.put(url, {
    headers: { origin: new URL(page.url()).origin },
    data: { baseRevision: 0, document: other },
  });
  expect(saved.status()).toBe(200);
  const conflict = page.waitForResponse(
    (r) => r.request().method() === "PUT" && r.url().endsWith(url),
  );
  await page.keyboard.type("Mi empresa");
  expect((await conflict).status()).toBe(409);
  const panel = page.getByRole("tabpanel", { name: word.title });
  await expect(panel.getByRole("alert")).toContainText("La copia cambió");
  await expect(
    panel.getByRole("region", { name: "Editor de " + word.title }),
  ).toBeVisible();
  await expect(page.getByLabel("Mensaje")).toBeDisabled();
  const persisted = stored.parse(await (await page.request.get(url)).json());
  expect(persisted).toEqual({ revision: 1, document: other });
});
