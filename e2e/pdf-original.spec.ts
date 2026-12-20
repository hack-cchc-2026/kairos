import { expect, test } from "@playwright/test";
import { pdf } from "../tests/pdf.mjs";
import { signUp } from "./sign-up";
import { newChat, openDocument } from "./workspace";

for (const role of ["Comprador", "Proveedor"] as const) {
  test(`${role} can open an uncited PDF in the document pane after reload`, async ({
    page,
  }) => {
    test.skip(
      process.env.OBJECT_STORAGE_PROVIDER !== "s3" ||
        process.env.AGENT_MODE !== "demo",
      "Needs a private test bucket and demo mode",
    );
    await signUp(page, role);
    await newChat(page);
    const name = "Certificado.pdf";
    const buffer = pdf(["Equipo disponible", "Vigencia de 18 meses"]);
    await page.locator('input[type="file"]').setInputFiles([
      { name, mimeType: "application/pdf", buffer },
      {
        name: "Nota.pdf",
        mimeType: "application/pdf",
        buffer: pdf(["Contacto de prueba"]),
      },
    ]);
    await page.getByLabel("Mensaje", { exact: true }).fill("Lee la nota");
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(
      page.getByRole("link", { name: "Ver original de " + name }),
    ).toBeVisible({ timeout: 15000 });
    await page.reload();
    const [original] = await Promise.all([
      page.waitForResponse((reply) => reply.url().endsWith("/view")),
      openDocument(page, name),
    ]);
    const frame = page.getByTitle("PDF original: " + name);
    await expect(frame).toHaveAttribute(
      "src",
      /\/view#page=1&navpanes=0&view=FitH$/,
    );
    expect(original.status()).toBe(200);
    expect(original.headers()["content-type"]).toBe("application/pdf");
    expect(original.headers()["cache-control"]).toContain("no-store");
    const panel = page.getByRole("tabpanel");
    await expect(frame).toBeVisible();
    expect(await frame.boundingBox()).toEqual(await panel.boundingBox());
    await expect(panel).toHaveText("");
    await expect(panel.getByRole("button")).toHaveCount(0);
    await expect(panel.getByRole("link")).toHaveCount(0);
    await page.getByRole("button", { name: "Ampliar documento" }).click();
    await expect(
      page.getByRole("button", { name: "Salir de lectura" }),
    ).toBeVisible();
    expect(await frame.boundingBox()).toEqual(await panel.boundingBox());
    const copy = await page.request.get(original.url());
    expect(await copy.body()).toEqual(buffer);
  });
}
