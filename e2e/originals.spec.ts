import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { signUp } from "./sign-up";
import { newChat } from "./workspace";
import { pdf } from "../tests/pdf.mjs";

test("download and reprocess an original in its own chat", async ({ page }) => {
  test.skip(
    process.env.OBJECT_STORAGE_PROVIDER !== "s3",
    "Needs an isolated S3 test bucket",
  );
  await signUp(page, "Comprador");
  await newChat(page);
  const buffer = Buffer.from("Lectura de prueba.\r\n");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "página 1.txt", mimeType: "text/plain", buffer });
  const send = async () => {
    await page
      .getByLabel("Mensaje", { exact: true })
      .fill("Prepara un borrador");
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
  };
  await send();
  const downloads = page.getByRole("link", {
    name: "Descargar original de página 1.txt",
  });
  await expect(downloads).toHaveCount(1, { timeout: 15000 });
  await page.reload();
  const download = page.waitForEvent("download");
  await downloads.first().click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("página 1.txt");
  expect(await readFile(await file.path())).toEqual(buffer);
  await page.getByLabel("Volver a procesar").selectOption({ index: 1 });
  await send();
  await expect(downloads).toHaveCount(2);
  await expect(page.getByLabel("Volver a procesar")).toHaveValue("");
});

test("shows the OCR code and preserves a download after a failed scan", async ({
  page,
}) => {
  test.skip(
    process.env.OBJECT_STORAGE_PROVIDER !== "s3" ||
      process.env.AGENT_MODE !== "demo",
    "Needs an isolated S3 test bucket and demo mode",
  );
  await signUp(page, "Comprador");
  await newChat(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "escaneo.pdf",
    mimeType: "application/pdf",
    buffer: pdf([""]),
  });
  await page.getByLabel("Mensaje", { exact: true }).fill("Lee el adjunto");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText(/\[OCR_CONFIG\]/)).toBeVisible({
    timeout: 15000,
  });
  const downloads = page.getByRole("link", {
    name: "Descargar original de escaneo.pdf",
  });
  await expect(downloads).toBeVisible();
  const picker = page.getByLabel("Volver a procesar");
  await expect(picker).toBeEnabled();
  await picker.selectOption({ index: 1 });
  await expect(page.locator('input[type="file"]')).toHaveValue("");
  await expect(page.getByLabel("Mensaje", { exact: true })).toHaveValue(
    "Lee el adjunto",
  );
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(downloads).toHaveCount(2);
  await expect(page.getByText(/\[OCR_CONFIG\]/)).toBeVisible();
});

test("Bob lets the supplier switch between an original and a replacement after a rejected upload", async ({
  page,
}) => {
  test.skip(
    process.env.OBJECT_STORAGE_PROVIDER !== "s3",
    "Needs an isolated S3 test bucket",
  );
  await signUp(page, "Proveedor");
  await newChat(page);
  const upload = page.locator('input[type="file"]');
  const message = page.getByLabel("Mensaje", { exact: true });
  const send = page.getByRole("button", { name: "Enviar", exact: true });
  const picker = page.getByLabel("Volver a procesar");
  const attach = (name: string, text: string) =>
    upload.setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(text),
    });
  await attach("original.txt", "Objeto de la oferta");
  await message.fill("Lee el original");
  await send.click();
  await expect(picker).toBeEnabled();
  await attach("vacio.txt", " ");
  await message.fill("Lee el reemplazo");
  await send.click();
  await expect(page.getByText(/no contiene texto legible/)).toBeVisible();
  await expect(upload).toHaveValue(/vacio\.txt$/);
  await picker.selectOption({ index: 1 });
  await expect(upload).toHaveValue("");
  await attach("nuevo.txt", "Objeto actualizado de la oferta");
  await expect(picker).toHaveValue("");
  await expect(message).toHaveValue("Lee el reemplazo");
  await send.click();
  await expect(
    page.getByRole("link", { name: "Descargar original de nuevo.txt" }),
  ).toBeVisible();
  await expect(message).toHaveValue("");
});
