import { expect, test } from "@playwright/test";
import { newChat } from "./workspace";
import { signUp } from "./sign-up";

for (const [role, agent] of [
  ["Comprador", "KAI"],
  ["Proveedor", "Bob"],
] as const) {
  test(`${agent} finishes the same turn after a reload during the reply`, async ({
    page,
  }) => {
    await signUp(page, role);
    await newChat(page);
    const question = "Enumera los pasos. " + "Un paso más. ".repeat(35).trim();
    const message = page.getByLabel("Mensaje");
    const log = page.getByRole("region", { name: "Conversación", exact: true });
    let submissions = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/turns")) submissions++;
    });

    await message.fill(question);
    const stream = page.waitForResponse((response) =>
      response.url().endsWith("/turns"),
    );
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    expect((await stream).ok()).toBe(true);
    const prefix = "Modo de prueba · ";
    await expect(log.getByText(prefix)).toBeVisible();
    await page.reload();

    const reply = log.getByText(prefix);
    await expect(reply).toBeVisible();
    await expect(message).toBeEnabled();
    const answer = await reply.innerText();
    await page.reload();
    await expect(log.getByText(answer, { exact: true })).toBeVisible();
    await expect(log.getByText(question, { exact: true })).toHaveCount(1);
    expect(submissions).toBe(1);
  });
}
