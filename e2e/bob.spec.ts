import { z } from "zod";
import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./sign-up";
import { openAccount, openTab, showConversation } from "./workspace";

const tsx = (...args: string[]) =>
  execFileSync("node_modules/.bin/tsx", args, { stdio: "pipe" });

async function signUpSupplier(page: Page) {
  return signUp(page, "Proveedor", "Oferente de prueba");
}

const demoName = "Servicio de limpieza de quebradas, recompra";

// A supplier with the demo Ficha de empresa who chooses the demo tender. Bob
// starts the evaluation on its own once the person chose.
async function chooseDemo(page: Page) {
  tsx("scripts/seed-demo.ts");
  const email = await signUpSupplier(page);
  tsx("scripts/seed-company.ts", email);

  await openAccount(page);
  await page.getByRole("link", { name: "Licitaciones" }).click();
  await expect(
    page.getByRole("heading", { name: "Licitaciones publicadas" }),
  ).toBeVisible();
  const demo = page.getByRole("listitem").filter({ hasText: demoName });
  await demo.getByRole("button", { name: "Preparar oferta" }).click();
  await expect(
    page.getByText("Recomendación: Participar con pendientes."),
  ).toBeVisible();

  return new URL(page.url()).searchParams.get("id")!;
}

async function ask(page: Page, text: string) {
  await showConversation(page);
  await page.getByLabel("Mensaje").fill(text);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
}

test("a supplier chooses a tender, reads its viability by area and has Bob prepare a basic draft", async ({
  page,
  browser,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  tsx("scripts/seed-demo.ts");
  const email = await signUpSupplier(page);
  tsx("scripts/seed-company.ts", email);

  await openAccount(page);
  await page.getByRole("link", { name: "Licitaciones" }).click();
  await expect(page.getByLabel("Monto máximo (CLP)")).toHaveValue("600000000");
  const demo = page.getByRole("listitem").filter({ hasText: demoName });
  await expect(demo).toContainText("Región Metropolitana");
  await page.getByLabel("Región").fill("Región de Aysén");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(
    page.getByText("No hay licitaciones publicadas con ese filtro."),
  ).toBeVisible();
  await page.getByLabel("Región").fill("");
  await page.getByRole("button", { name: "Filtrar" }).click();

  // Choosing is the person's: Bob evaluates the three areas on its own.
  await demo.getByRole("button", { name: "Preparar oferta" }).click();
  await expect(
    page.getByText("Evalúa si me conviene participar en esta licitación."),
  ).toBeVisible();
  await expect(
    page.getByText("Recomendación: Participar con pendientes."),
  ).toBeVisible();
  const conversationId = new URL(page.url()).searchParams.get("id")!;

  await openTab(page, "Oferta");
  for (const area of ["Económica", "Técnica", "Legal"])
    await expect(
      page.getByRole("heading", { name: area + " · Viable con pendientes" }),
    ).toBeVisible();
  const panel = page.getByRole("tabpanel", { name: "Oferta" });
  await expect(panel.getByText("vence antes del cierre")).toBeVisible();
  await expect(
    page.getByText("Bob todavía no preparó el APU de esta Partida", {
      exact: false,
    }),
  ).toHaveCount(4);

  // Without a yield, Bob prepares what it can and asks for it.
  await ask(page, "Prepara el borrador de la oferta.");
  await expect(page.getByText("necesito el rendimiento")).toBeVisible();

  await ask(page, "Prepara el borrador. Estimo 0,02 horas de camión por m2.");
  await expect(
    page.getByText("Finanzas propone CLP 950 por m2", { exact: false }),
  ).toBeVisible();

  await openTab(page, "Oferta");
  const identification = page
    .getByRole("article")
    .filter({ hasText: "Identificación del oferente" });
  await expect(identification.getByLabel("RUT")).toHaveValue("76.000.000-0");
  await expect(identification.getByLabel("Teléfono")).toHaveValue(
    "+56 2 0000 0000",
  );
  await expect(
    panel.getByRole("button", { name: /^Editar Metodología/ }),
  ).toHaveAccessibleDescription(/Camión tolva 10 m3/);
  await expect(
    page.getByLabel(/Maquinaria · Hora de camión tolva propio/),
  ).toHaveValue("38000");
  // B10: the yield becomes a forecast over the published quantity.
  await expect(
    page.getByText(
      /Consumo previsto: 1\.700 hora · CLP 64\.600\.000 de costo directo para la cantidad publicada\./,
    ),
  ).toHaveCount(1);
  await expect(page.getByText("Precio por confirmar")).toHaveCount(1);
  await expect(page.getByText("Sin precio unitario")).toHaveCount(3);
  await expect(
    page.getByText("Bob todavía no preparó el APU de esta Partida", {
      exact: false,
    }),
  ).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "Enviar oferta" }),
  ).toBeDisabled();

  // Bob keeps what the person corrected when it prepares again.
  await identification.getByLabel("Teléfono").fill("+56 9 1111 1111");
  await page.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  await ask(page, "Prepara el borrador. Estimo 0,02 horas de camión por m2.");
  await expect(
    page.getByText("Técnica conservó la sección", { exact: false }),
  ).toHaveCount(2);
  await openTab(page, "Oferta");
  await expect(identification.getByLabel("Teléfono")).toHaveValue(
    "+56 9 1111 1111",
  );
  expect(errors).toEqual([]);

  const other = await browser.newPage({ baseURL });
  await signUpSupplier(other);
  expect(
    (
      await other.request.get(`/api/conversations/${conversationId}/offer`)
    ).status(),
  ).toBe(404);
  await other.close();
});

test("a supplier confirms the prices of a complete Oferta and cannot send it without the two reviews", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const conversationId = await chooseDemo(page);
  await openTab(page, "Oferta");

  // Unsaved text holds the person on this tab and survives a refused save.
  const identification = page
    .getByRole("article")
    .filter({ hasText: "Identificación del oferente" });
  const phone = identification.getByLabel("Teléfono");
  await phone.fill("+56 9 1111 1111");
  await expect(page.getByLabel("Mensaje")).toBeDisabled();
  tsx("e2e/complete-offer.ts", conversationId);
  await page.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(
    page.getByText("La Oferta cambió desde que la abriste."),
  ).toBeVisible();
  await expect(phone).toHaveValue("+56 9 1111 1111");
  await page.getByRole("button", { name: "Descartar cambios" }).first().click();
  await expect(phone).toHaveValue("");
  await expect(page.getByLabel("Mensaje")).toBeEnabled();

  await page.reload();
  await openTab(page, "Oferta");
  await expect(page.getByText("Precio por confirmar")).toHaveCount(4);
  await expect(
    page
      .getByRole("link", {
        name: "Precio publicado en la web, consultado el 2026-12-19",
      })
      .first(),
  ).toHaveAttribute("href", "https://ferreteria.example/saco-120");
  await page.getByRole("button", { name: "Confirmar precios" }).click();
  await expect(page.getByText("Precio confirmado")).toHaveCount(4);
  await expect(page.getByText("Total: CLP 83.795.760")).toBeVisible();
  await expect(
    page.getByText("El total queda bajo la mitad del Presupuesto disponible"),
  ).toBeVisible();
  await page.getByLabel("Plazo de inicio en días corridos").fill("10");
  await page.getByLabel("Acepta las bases").selectOption("true");
  await page.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();

  // Complete, the Oferta still waits for the two reviews of ADR 0033 (ADR 0052).
  await expect(
    page.getByText("Revisión adversarial del comité evaluador"),
  ).toBeVisible();
  await expect(
    page.getByText("Revisión adversarial de la empresa"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enviar oferta" }),
  ).toBeDisabled();
  const offerUrl = `/api/conversations/${conversationId}/offer`;
  const { revision } = z
    .object({ revision: z.number() })
    .parse(await (await page.request.get(offerUrl)).json());
  const direct = await page.request.post(offerUrl + "/submit", {
    data: { baseRevision: revision },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(direct.status()).toBe(422);
  expect(
    z
      .object({ issues: z.array(z.object({ path: z.string() })) })
      .parse(await direct.json())
      .issues.map((issue) => issue.path),
  ).toEqual(["buyerReview", "bidderReview"]);
  await page.reload();
  await openTab(page, "Oferta");
  await expect(
    page.getByLabel("Plazo de inicio en días corridos"),
  ).toBeEnabled();

  await page.goto("/tenders?region=");
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: demoName })
      .getByRole("link", { name: "Abrir oferta" }),
  ).toHaveAttribute("href", "/chat?id=" + conversationId);
  expect(errors).toEqual([]);
});
