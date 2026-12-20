import { expect, test, type Page } from "@playwright/test";

// Signing up or in always opens "Mis licitaciones", even for an account
// without a Licitación or an Oferta yet.
export async function expectHome(page: Page) {
  await expect(page).toHaveURL(/\/chat$/);
  await expect(
    page.getByRole("heading", { name: "Mis licitaciones", level: 1 }),
  ).toBeVisible();
}

// better-auth allows three sign-ups every ten seconds per address, and specs run
// in parallel, so a refused attempt waits out the window and tries again. The
// form clears itself after each attempt, so every attempt fills it again.
async function retried(
  page: Page,
  path: string,
  submit: () => Promise<number>,
  reopen: () => Promise<void>,
) {
  let status = await submit();
  for (let retries = 8; status === 429 && retries > 0; retries--) {
    test.info().setTimeout(test.info().timeout + 11_000);
    await page.waitForTimeout(11_000);
    await reopen();
    status = await submit();
  }
  // A spec must not go on with an account that does not exist.
  if (status !== 200) throw new Error(path + " answered " + status + ".");
  await expectHome(page);
}

const answer = (page: Page, path: string) =>
  page.waitForResponse((r) => r.url().includes("/api/auth/" + path));

export async function signUp(
  page: Page,
  role: "Comprador" | "Proveedor",
  name = "Test",
  password = crypto.randomUUID(),
) {
  const email = crypto.randomUUID() + "@example.com";
  const submit = async () => {
    await page.getByLabel("Nombre").fill(name);
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña").fill(password);
    await page.getByRole("radio", { name: role }).click();
    const response = answer(page, "sign-up");
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    return (await response).status();
  };

  await page.goto("/chat");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await retried(page, "Sign-up", submit, async () => {
    if (
      await page.getByRole("heading", { name: "Iniciar sesión" }).isVisible()
    ) {
      await page.getByRole("button", { name: "Crear cuenta" }).click();
    }
  });

  return email;
}

export async function signIn(page: Page, email: string, password: string) {
  const submit = async () => {
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña").fill(password);
    const response = answer(page, "sign-in");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    return (await response).status();
  };

  await page.goto("/login");
  await retried(page, "Sign-in", submit, async () => {});
}
