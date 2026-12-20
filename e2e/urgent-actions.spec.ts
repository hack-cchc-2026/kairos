import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, tenders } from "../src/server/schema";
import { demoTender } from "../src/tenders/demo";
import { pendingFor, TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { writeDocument } from "./document-field";
import { signUp } from "./sign-up";
import { showConversation } from "./workspace";

async function openDraft(page: Page, pendingDocuments = false) {
  const email = await signUp(page, "Comprador");
  const [buyer] = await db.select().from(user).where(eq(user.email, email));
  const [chat] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning();
  const { criteria, previousTender, bases } = demoTender;
  const [economic, experience, technical] = criteria.items;
  await db.insert(tenders).values({
    ownerId: buyer.id,
    conversationId: chat.id,
    schemaVersion: TENDER_SCHEMA_VERSION,
    data: {
      ...demoTender,
      bases: pendingDocuments
        ? {
            ...bases,
            administrative: [
              bases.administrative[0],
              {
                ...bases.administrative[1],
                text: pendingFor("legal", "Falta definir las multas."),
              },
            ],
          }
        : bases,
      schedule: {
        ...demoTender.schedule,
        closing: "2099-01-20T15:00:00-03:00",
        opening: "2099-01-20T16:00:00-03:00",
        award: "2099-02-19T15:00:00-03:00",
      },
      previousTender: {
        ...previousTender,
        criteria: criteria.items.map(({ name, weight }) => ({ name, weight })),
      },
      criteria: {
        ...criteria,
        tieBreak: pendingDocuments ? undefined : criteria.tieBreak,
        items: [economic, { ...experience, weight: 20 }, technical],
      },
    },
  });
  await page.goto("/chat?id=" + chat.id);
  await showConversation(page);
  return page.url();
}

async function openDocuments(page: Page) {
  await openDraft(page, true);
  await page
    .getByRole("banner")
    .getByRole("button", { name: /acciones urgentes/i })
    .click();
  return page.getByRole("tabpanel", { name: /Acciones urgentes/ });
}

for (const [label, width] of [
  ["Multas", 1440],
  ["Regla de desempate", 390],
] as const) {
  test(`protects unsaved ${label} in the urgent tab until discard`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const panel = await openDocuments(page);
    const form = panel.getByRole("form", { name: label, exact: true });
    const ficha = page.getByRole("tab", { name: "Ficha" });
    const accept = panel.getByRole("button", { name: "Aceptar propuesta" });
    const otherEditor = panel.getByRole("button", {
      name: label === "Multas" ? "Editar Regla de desempate" : "Editar Multas",
    });
    await expect(otherEditor).toBeVisible();
    const draft = "Texto en revisión de la persona compradora.";
    await writeDocument(page, label, draft, form);
    await expect(ficha).toBeDisabled();
    await expect(accept).toBeDisabled();
    await expect(otherEditor).toBeHidden();
    await expect(page.getByLabel("Mensaje")).toBeDisabled();
    await panel.getByRole("button", { name: "Descartar cambios" }).click();
    await expect(form).not.toContainText(draft);
    await expect(ficha).toBeEnabled();
    await expect(accept).toBeEnabled();
    await expect(otherEditor).toBeVisible();
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
  });
}

for (const { label, path, action, result, text, width } of [
  {
    label: "Multas",
    path: "**/clause",
    action: "Guardar cláusula",
    result: "Cláusula guardada.",
    text: "Multa de una UTM por día de atraso.",
    width: 1440,
  },
  {
    label: "Regla de desempate",
    path: "**/tie-break",
    action: "Validar desempate",
    result: "Regla de desempate guardada.",
    text: "Se prefiere el mayor puntaje en Experiencia.",
    width: 390,
  },
]) {
  test(`saving ${label} pauses its editor and keeps the text for retry after a failure`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const panel = await openDocuments(page);
    const form = panel.getByRole("form", { name: label, exact: true });
    await writeDocument(page, label, text, form);
    await form.getByRole("button", { name: "Editar " + label }).click();
    const editor = form.getByRole("region", { name: label, exact: true });
    await expect(editor).toBeVisible();
    const respond = Promise.withResolvers<void>();
    await page.route(
      path,
      async (route) => {
        await respond.promise;
        await route.fulfill({
          status: 503,
          json: { message: "Guardado interrumpido." },
        });
      },
      { times: 1 },
    );
    const save = form.getByRole("button", { name: action });
    const saving = page.waitForRequest(path);
    try {
      await save.click();
      await saving;
      for (const mode of ["Modo oscuro", "Modo claro"]) {
        await page.getByRole("button", { name: mode }).click();
        await expect(editor).toHaveCount(0);
        await expect(form).toContainText(text);
        await expect(save).toBeDisabled();
      }
    } finally {
      respond.resolve();
    }
    await expect(page.getByText("Guardado interrumpido.")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Ficha" })).toBeDisabled();
    await expect(save).toBeEnabled();
    const retry = page.waitForRequest(path);
    await save.click();
    expect((await retry).postDataJSON()).toMatchObject({ text });
    await expect(form).toHaveCount(0);
    await expect(page.getByText(result)).toBeVisible();
    await expect(page.getByRole("tab", { name: "Ficha" })).toBeEnabled();
  });
}

test("refreshing after a revision conflict preserves the unsaved clause for review", async ({
  page,
}) => {
  const panel = await openDocuments(page);
  const form = panel.getByRole("form", { name: "Multas" });
  const text = "Multa de dos UTM por día de atraso.";
  await writeDocument(page, "Multas", text, form);

  const other = await page.context().newPage();
  await other.goto(page.url());
  await other
    .getByRole("banner")
    .getByRole("button", { name: /acciones urgentes/i })
    .click();
  await other.getByRole("button", { name: "Aceptar propuesta" }).click();
  await expect(
    other.getByText("Propuesta aceptada e incorporada."),
  ).toBeVisible();
  await other.close();

  const save = form.getByRole("button", { name: "Guardar cláusula" });
  const conflict = page.waitForResponse("**/clause");
  await save.click();
  expect((await conflict).status()).toBe(409);
  await panel.getByRole("button", { name: "Actualizar borrador" }).click();
  await expect(panel).toContainText("Borrador actualizado.");
  await expect(form).toContainText(text);
  await expect(page.getByRole("tab", { name: "Ficha" })).toBeDisabled();
  await save.click();
  await expect(panel).toContainText("Cláusula guardada.");
});

test("the buyer authorizes a correction and confirms the amount in the same tab", async ({
  page,
}) => {
  const url = await openDraft(page);
  const bell = page
    .getByRole("banner")
    .getByRole("button", { name: /acciones urgentes/i });
  await expect(bell).toHaveAccessibleName(/2/);
  await expect(
    page.getByRole("complementary", { name: /Conversación/ }),
  ).not.toContainText("Acciones urgentes");
  await bell.press("Enter");
  const panel = page.getByRole("tabpanel", { name: /Acciones urgentes/ });
  await expect(panel).toBeVisible();
  await expect(bell).toHaveAccessibleName(/2/);
  await expect(panel).toContainText("Experiencia 25 %");
  await expect(panel).not.toContainText("previousTender.");
  await expect(
    panel.getByRole("heading", { name: "Propuestas por autorizar (1)" }),
  ).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const mode of ["Modo oscuro", "Modo claro"]) {
      await page.getByRole("button", { name: mode }).click();
      await expect(panel).toBeVisible();
      await expect(bell).toBeInViewport();
      await expect
        .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
      await page.screenshot({
        animations: "disabled",
        path: test.info().outputPath(width + "-" + mode + ".png"),
      });
    }
  }
  await panel.getByRole("button", { name: "Aceptar propuesta" }).click();
  await expect(bell).toHaveAccessibleName(/1/);
  await expect(panel).toContainText(/propuesta (aceptada|aplicada)/i);
  const confirm = panel.getByRole("button", { name: "Confirmar monto" });
  await expect(confirm).toBeDisabled();
  await panel.getByRole("checkbox", { name: /Confirmo/ }).check();
  await confirm.click();
  await expect(panel).toContainText(/monto confirmado/i);
  await expect(panel.getByRole("button", { name: /Publicar/ })).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await page.reload();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  await expect(bell).toHaveAccessibleName(/\(0\)/);
  await bell.click();
  await expect(panel).toContainText("No hay acciones urgentes pendientes.");
  await expect(panel).not.toContainText("Monto confirmado.");
  await page.getByRole("button", { name: "Cerrar Acciones urgentes" }).click();
  await expect(bell).toBeFocused();
});

test("rejecting a suggestion keeps its blocker and a stale decision fails inline", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const url = await openDraft(page);
  const other = await page.context().newPage();
  await other.goto(url);
  await other
    .getByRole("button", { name: /acciones urgentes/i })
    .first()
    .click();
  const bell = page
    .getByRole("banner")
    .getByRole("button", { name: /acciones urgentes/i });
  await bell.click();
  const panel = page.getByRole("tabpanel", { name: /Acciones urgentes/ });
  await panel.getByRole("button", { name: "Rechazar propuesta" }).click();
  await expect(
    panel.getByRole("button", { name: "Aceptar propuesta" }),
  ).toHaveCount(0);
  await expect(panel).toContainText("95%");
  await expect(bell).toHaveAccessibleName(/2/);
  await expect(page).toHaveURL(url);

  const stale = other.getByRole("tabpanel", { name: /Acciones urgentes/ });
  await stale.getByRole("button", { name: "Aceptar propuesta" }).click();
  await expect(stale).toContainText(/versión cambió|ya no aplica/i);
  await expect(other).toHaveURL(url);
  const refresh = stale.getByRole("button", { name: "Actualizar borrador" });
  await other.route("**/api/conversations/*", (route) => route.abort(), {
    times: 1,
  });
  await refresh.click();
  await expect(stale).toContainText("No se pudo actualizar el borrador");
  await refresh.click();
  await expect(
    stale.getByRole("button", { name: "Aceptar propuesta" }),
  ).toHaveCount(0);
  await other.close();

  const request = panel.getByRole("textbox", { name: "Mensaje a KAI" });
  await request.fill("Vuelve a revisar la licitación.");
  await expect(page.getByRole("tab", { name: "Ficha" })).toBeDisabled();
  await panel.getByRole("button", { name: "Enviar a KAI" }).click();
  await expect(panel).toContainText("KAI respondió");
  await expect(page).toHaveURL(url);
});
