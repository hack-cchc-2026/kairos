import { expect, type Page } from "@playwright/test";

// The "Cuenta" sheet holds "Nuevo chat", "Memoria", the page of the
// account's role, the saved conversations and "Salir". Beside a conversation
// it opens from the left plan, which a phone keeps in a sheet.
export async function openAccount(page: Page) {
  const account = page
    .getByRole("button", { name: "Cuenta", exact: true })
    .first();
  const plan = page.getByRole("button", { name: "Plan y documentos" });
  if (!(await account.isVisible()) && (await plan.isVisible()))
    await plan.click();
  await account.click();
}

// Signing in opens "Mis licitaciones", which has no composer. A spec that
// talks to KAI or Bob opens an empty conversation first.
export async function newChat(page: Page) {
  await page.goto("/chat?new=1");
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
}

// A phone shows the documents or the conversation, one at a time. A wide
// screen keeps the conversation beside the documents, so nothing changes.
// The composer stays disabled until hydration settles the phone layout.
const settled = (page: Page) =>
  expect(page.getByLabel("Mensaje")).toBeEnabled();

export async function showConversation(page: Page) {
  await settled(page);
  const show = page.getByRole("button", { name: "Mostrar conversación" });
  if (await show.isVisible()) await show.click();
}

export async function openTab(page: Page, name: string) {
  await settled(page);
  const back = page.getByRole("button", { name: "Volver al documento" });
  if (await back.isVisible()) await back.click();
  await page.getByRole("tab", { name }).click();
}

// The tab even while a phone shows the conversation instead of the strip.
export const tab = (page: Page, name: string) =>
  page.getByRole("tab", { name, includeHidden: true });

// A document that does not open by itself waits in the tree: beside the
// workspace from 1100 px, in the "Plan y documentos" sheet below that.
export async function openDocument(page: Page, name: string) {
  await settled(page);
  const column = page.getByRole("complementary", { name: "Plan y documentos" });
  if (!(await column.isVisible()))
    await page.getByRole("button", { name: "Plan y documentos" }).click();
  await page.getByRole("button", { name, exact: true }).click();
}
