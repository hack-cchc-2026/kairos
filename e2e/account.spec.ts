import { profile } from "../src/profile/index";
import { expect, test } from "@playwright/test";
test("sign up, attach a file, review its source and edit a draft", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/chat");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Nombre").fill("Test");
  await page
    .getByLabel("Correo electrónico")
    .fill(crypto.randomUUID() + "@example.com");
  await page.getByLabel("Contraseña").fill(crypto.randomUUID());
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByRole("button", { name: "Conversaciones" }).click();
  await page
    .getByRole("button", { name: "Memoria", exact: true })
    .click({ timeout: 3500 });
  const enabled = page.getByRole("switch", { name: "Usar en todos mis chats" });
  await expect(enabled).not.toBeChecked();
  await page.getByLabel("Preferencias").fill("Usá unidades métricas");
  await enabled.click();
  await page.getByRole("button", { name: "Guardar memoria" }).click();
  await expect(enabled).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: "Conversaciones" }).click();
  await page.getByRole("button", { name: "Memoria", exact: true }).click();
  await expect(enabled).toBeChecked();
  await expect(page.getByLabel("Preferencias")).toHaveValue(
    "Usá unidades métricas",
  );
  await page.getByRole("button", { name: "Borrar memoria" }).click();
  await page.getByRole("button", { name: "Guardar memoria" }).click();
  await expect(enabled).toBeHidden();
  await page.keyboard.press("Escape");
  const { maxMessageChars, maxFiles, maxFileMiB } = profile.limits;
  await expect(page.getByLabel("Mensaje")).toHaveAttribute(
    "maxlength",
    String(maxMessageChars),
  );
  await expect(
    page.getByText(`PDF o TXT · hasta ${maxFiles} de ${maxFileMiB} MiB`),
  ).toBeVisible();
  await page.getByLabel("Mensaje").fill("Prepará un borrador");
  await page.locator("input[type=file]").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Sala Norte"),
  });
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByRole("button", { name: /nota.txt · pág/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Sala Norte");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Borrador" }).click();
  const text = page.getByLabel("Contenido");
  await expect(text).toHaveValue("Sala Norte");
  await text.fill("Sala Sur");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("tab", { name: "Conversación" })).toBeEnabled();
  await page.reload();
  await page.getByRole("tab", { name: "Borrador" }).click();
  await expect(text).toHaveValue("Sala Sur");
  await page.getByRole("button", { name: "Nuevo chat" }).click();
  await expect(page.getByLabel("Mensaje")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Borrador" })).toHaveCount(0);
  const report = await context.newPage();
  await report.setContent(
    '<p style="break-after:page">Taller</p><p>Sala Norte</p>',
  );
  const pdf = await report.pdf();
  await page.getByLabel("Mensaje").fill("Prepará un borrador");
  await page.locator("input[type=file]").setInputFiles({
    name: "taller.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(
    page.getByRole("button", { name: /taller.pdf · pág/ }),
  ).toBeVisible({ timeout: 12000 });
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(
    page.getByRole("link", { name: "Iniciar sesión" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("invalid login and rate limits have distinct messages", async ({
  page,
}) => {
  await page.goto("/login");
  const email = crypto.randomUUID() + "@example.com";
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(crypto.randomUUID());
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText(/Revisá tus datos/)).toBeVisible();
  await page.route("**/api/auth/sign-in/email", (route) =>
    route.fulfill({ status: 429, json: { message: "Too many requests" } }),
  );
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(crypto.randomUUID());
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText(/Demasiados intentos/)).toBeVisible({
    timeout: 2500,
  });
});
