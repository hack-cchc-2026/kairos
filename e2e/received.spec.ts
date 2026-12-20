import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";
import { openAccount } from "./workspace";

test("a buyer reads the Oferta sent to their tender", async ({ page }) => {
  const email = await signUp(page, "Comprador", "Comprador de prueba");
  const name = execFileSync(
    "node_modules/.bin/tsx",
    ["e2e/receive-offer.ts", email],
    { encoding: "utf8" },
  ).trim();

  await openAccount(page);
  await page.getByRole("link", { name: "Ofertas recibidas" }).click();
  const offer = page.getByRole("article");
  await expect(offer).toHaveCount(1);
  await expect(offer.getByRole("heading", { level: 2 })).toHaveText(name);
  await expect(offer.getByRole("heading", { level: 4 })).toHaveText([
    "Identificación del oferente",
    "Experiencia y maquinaria del oferente",
    "Plazo de inicio y aceptación de las bases",
    "Oferta técnica",
    "Precios por Partida",
  ]);
  await expect(offer.getByText("Constructora de ejemplo SpA")).toBeVisible();
  await expect(
    offer.getByText("Responde al Criterio «Propuesta técnica» (15 %)").first(),
  ).toBeVisible();
  await expect(offer.getByText("Total: CLP 130.320.000")).toBeVisible();
});
