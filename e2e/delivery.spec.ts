import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { writeDocument } from "./document-field";
import { signUp } from "./sign-up";
import { openAccount, openTab, showConversation } from "./workspace";
const tsx = (...args: string[]) =>
  execFileSync("node_modules/.bin/tsx", args, { encoding: "utf8" }).trim();
const offer = z.object({
  id: z.uuid(),
  revision: z.int(),
  status: z.string(),
  tender: z.object({ id: z.uuid() }),
});
async function prepare(page: Page, tenderId: string) {
  const email = await signUp(page, "Proveedor", "Oferente");
  tsx("scripts/seed-company.ts", email);
  await openAccount(page);
  await page.getByRole("link", { name: "Licitaciones" }).click();
  await page
    .getByRole("listitem")
    .filter({ hasText: tenderId })
    .getByRole("button", { name: "Preparar oferta" })
    .click();
  await expect(
    page.getByText("Recomendación: Participar con pendientes."),
  ).toBeVisible({ timeout: 30000 });
  await showConversation(page);
  await page
    .getByLabel("Mensaje")
    .fill(
      "Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un.",
    );
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText("Revisa las tablas de la Ficha")).toBeVisible({
    timeout: 15000,
  });
  await openTab(page, "Oferta");
  await page.getByLabel("Plazo de inicio en días corridos").fill("12");
  await page.getByLabel("Acepta las bases").selectOption("false");
  await page.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  const plan = "Inspección diaria " + tenderId + "\nCharla de cinco minutos.";
  await writeDocument(page, "Plan de seguridad y prevención de riesgos", plan);
  await expect(page.getByLabel("Mensaje")).toBeDisabled();
  await page.getByRole("button", { name: "Guardar oferta técnica" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  const id = new URL(page.url()).searchParams.get("id");
  const saved = await page.request.get("/api/conversations/" + id + "/offer");
  expect(
    z
      .object({
        data: z.object({ technical: z.record(z.string(), z.unknown()) }),
      })
      .parse(await saved.json()).data.technical.seguridad,
  ).toBe(plan);
  await page.getByRole("button", { name: "Confirmar precios" }).click();
  await expect(page.getByText("Precio confirmado")).toHaveCount(4);
  await expect(page.getByText("Total: CLP 130.910.000")).toBeVisible();
}
async function review(page: Page) {
  await page.getByRole("button", { name: "Pedir ambas revisiones" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled({ timeout: 15000 });
  await openTab(page, "Oferta");
  await expect(
    page.getByRole("heading", { name: /Vigente · Lectura/ }),
  ).toHaveCount(2);
  await expect(
    page.getByText("Verifica el margen", { exact: false }),
  ).toBeVisible();
}
test("the buyer receives exactly the Oferta reviewed and sent by the supplier", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120000);
  const buyer = await browser.newPage({ baseURL });
  const tenderId = tsx(
    "e2e/published-tender.ts",
    await signUp(buyer, "Comprador", "Comprador"),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page, tenderId);
  const id = new URL(page.url()).searchParams.get("id");
  const url = "/api/conversations/" + id + "/offer";
  const read = async () =>
    offer.parse(await (await page.request.get(url)).json());
  const tree = page.getByRole("complementary", { name: "Plan y documentos" });
  await expect(tree.getByText("5 de 8")).toBeVisible();
  await showConversation(page);
  await page.getByLabel("Mensaje").fill("¿Cómo va la oferta?");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText(/5 de 8 pasos completados/)).toBeVisible();
  await openTab(page, "Oferta");
  const original = await read();
  expect(original.tender.id).toBe(tenderId);
  const send = page.getByRole("button", { name: "Enviar oferta" });
  await expect(send).toBeDisabled();
  await review(page);
  await expect(tree.getByText("7 de 8")).toBeVisible();
  await expect(
    page.getByText(/Las dos revisiones están vigentes/),
  ).toBeVisible();
  const first = await read();
  const acknowledge = page.getByRole("checkbox", { name: /Reconozco/ });
  await expect(send).toBeDisabled();
  await acknowledge.check();
  await expect(send).toBeEnabled();
  await page.getByLabel("Plazo de inicio en días corridos").fill("13");
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(page.getByText(/Está vencida/)).toHaveCount(2);
  await expect(
    page.getByText(/Ya puedes pedir ambas revisiones/),
  ).toBeVisible();
  await expect(send).toBeDisabled();
  await expect(tree.getByText("5 de 8")).toBeVisible();
  const submit = (baseRevision: number, acknowledgedIds: string[]) =>
    page.request.post(url + "/submit", {
      data: { baseRevision, acknowledgedIds },
      headers: { origin: new URL(page.url()).origin },
    });
  expect((await submit(first.revision, ["bases"])).status()).toBe(409);
  expect((await submit((await read()).revision, ["bases"])).status()).toBe(422);
  await review(page);
  await expect(acknowledge).not.toBeChecked();
  const current = await read();
  expect((await submit(current.revision, [])).status()).toBe(422);
  await page.getByRole("button", { name: "Modo oscuro" }).click();
  await expect(acknowledge).toBeVisible();
  await page.getByRole("button", { name: "Modo claro" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Volver al documento" }).click();
  await expect(page.getByRole("tabpanel", { name: "Oferta" })).toBeVisible();
  await expect(acknowledge).toBeVisible();
  await page.getByRole("button", { name: "Modo oscuro" }).click();
  await acknowledge.check();
  await expect(acknowledge).toBeChecked();
  await expect(send).toBeEnabled();
  await send.click();
  await expect(
    page.getByText("Oferta enviada el", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Plan y documentos" }).click();
  await expect(page.getByRole("dialog").getByText("8 de 8")).toBeVisible();
  expect(await read()).toMatchObject({
    id: original.id,
    status: "submitted",
    revision: current.revision + 1,
  });
  expect((await buyer.request.get(url)).status()).toBe(404);
  await openAccount(buyer);
  await buyer.getByRole("link", { name: "Ofertas recibidas" }).click();
  const received = buyer.getByRole("article");
  await expect(received).toHaveAttribute("data-offer-id", original.id);
  for (const value of [
    "Entrega " + tenderId,
    "Constructora Cordillera",
    "Inspección diaria " + tenderId,
    "CLP 950",
    "CLP 1.425",
    "CLP 47.500",
    "Total: CLP 130.910.000",
  ])
    await expect(received).toContainText(value);
  await expect(received.getByText("13", { exact: true })).toBeVisible();
  expect(await buyer.content()).not.toMatch(
    /Verifica el margen|El Anexo indica|buyerReview|bidderReview|acknowledgedIds|Hora de camión tolva propio|legalViability/,
  );
  await buyer.close();
});
