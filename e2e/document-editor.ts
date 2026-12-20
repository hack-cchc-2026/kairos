import { z } from "zod";
import { draft } from "../src/shared/contracts";
import { plainText } from "../src/shared/univer";
import { expect, type Page } from "@playwright/test";
import { openTab } from "./workspace";

export const borrador = (page: Page) =>
  page.getByRole("region", { name: "Editor del Borrador" });

export async function draftFrom(page: Page, words: string) {
  await page.getByLabel("Mensaje").fill("Prepará un borrador");
  await page.locator("input[type=file]").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(words),
  });
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Borrador de prueba guardado.")).toBeVisible();
  await openBorrador(page);
}

export async function openBorrador(page: Page) {
  await openTab(page, "Borrador");
  await expect(
    borrador(page).getByRole("toolbar", { name: "Inicio" }),
  ).toBeVisible({ timeout: 15_000 });
}

export async function selectAll(page: Page) {
  const canvas = borrador(page).locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Univer Docs has no canvas.");
  await canvas.click({ position: { x: box.width / 2, y: 60 } });
  await expect(
    borrador(page).locator('[contenteditable="true"]'),
  ).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
}

export async function replaceText(page: Page, words: string) {
  await selectAll(page);
  await page.keyboard.type(words);
}

// A toolbar button. A narrow toolbar keeps the inline formats under «Más».
export async function toolbarButton(page: Page, name: string) {
  const inline = borrador(page)
    .getByRole("toolbar", { name: "Inicio" })
    .getByRole("button", { name, exact: true });
  if (await inline.isVisible()) return inline;
  await borrador(page).getByRole("button", { name: "Más" }).click();
  return page
    .locator("[data-radix-popper-content-wrapper]")
    .getByRole("button", { name, exact: true });
}

const conversation = z.object({
  artifact: draft.extend({
    revision: z.number().int().positive(),
    documentId: z.string(),
    author: z.string(),
    createdAt: z.string(),
  }),
});

export async function storedDocument(page: Page) {
  const id = new URL(page.url()).searchParams.get("id");
  const response = await page.request.get("/api/conversations/" + id);
  const { artifact } = conversation.parse(await response.json());
  return artifact;
}

export async function storedText(page: Page) {
  return plainText((await storedDocument(page)).document);
}
