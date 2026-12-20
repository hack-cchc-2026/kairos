import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { searchPath } from "../src/server/search-path";
import { tenders } from "../src/server/schema";
import { previousTenderPdfs } from "../tests/previous-tender";
import { lasCondesPriceUploads } from "../tests/las-condes-prices";
import { writeDocument } from "./document-field";
import { signUp } from "./sign-up";
import { newChat, openAccount, openTab, showConversation } from "./workspace";

// OT 02 and 13: the whole journey through the application. Nothing here
// inserts a Licitación, an Oferta or a result: the database is only read to
// record the ids at each checkpoint. The first failing step is the first
// part of the journey the application does not cover yet.

// A pool of this file only: other specs in the same worker close the
// shared one in their own afterAll.
const db = drizzle(
  new Pool({ connectionString: process.env.DATABASE_URL, options: searchPath }),
);
test.afterAll(() => db.$client.end());

const pdfs = previousTenderPdfs().map(({ name, bytes }) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(bytes),
}));

const turnFinished = (page: Page) =>
  page.waitForEvent("requestfinished", {
    predicate: (request) =>
      request.method() === "POST" &&
      /^\/api\/conversations\/[^/]+\/turns$/.test(
        new URL(request.url()).pathname,
      ),
    timeout: 30000,
  });

async function say(
  page: Page,
  text: string,
  files: { name: string; mimeType: string; buffer: Buffer }[] = [],
) {
  await showConversation(page);
  await page.getByLabel("Mensaje").fill(text);
  if (files.length > 0)
    await page.locator("input[type=file]").setInputFiles(files);
  const finished = turnFinished(page);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await finished;
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
}

const conversationOf = (page: Page) =>
  new URL(page.url()).searchParams.get("id") ?? "";

async function tenderOf(conversationId: string) {
  const [row] = await db
    .select({ id: tenders.id, status: tenders.status })
    .from(tenders)
    .where(eq(tenders.conversationId, conversationId));

  return row;
}

const offerView = z.object({
  id: z.string(),
  status: z.string(),
  tender: z.object({ id: z.string() }),
});

async function completeGeneratedOffer(page: Page) {
  await say(
    page,
    "Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un.",
  );
  await openTab(page, "Oferta");
  await page
    .getByLabel("Domicilio", { exact: true })
    .fill("Calle de ejemplo 123");
  const rut = page.getByLabel("RUT del representante legal", { exact: true });
  await expect(rut).toHaveValue("");
  await rut.fill("11.111.111-1");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("demo@example.invalid");
  const dates = page
    .getByLabel("Fecha de inicio", { exact: true })
    .filter({ visible: true });
  await expect(dates).toHaveCount(3);
  for (const date of await dates.all()) await date.fill("2023-01-01");
  await page
    .getByLabel("Declara conocer y aceptar las bases")
    .selectOption("false");
  await page.getByLabel("Declara no estar afecto").selectOption("true");
  await page.getByLabel("Declara conocer los lugares").selectOption("true");
  await page.getByLabel("Acepta el pacto").selectOption("true");
  await page.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  await writeDocument(
    page,
    "Plan de seguridad y prevención de riesgos",
    "Inspección diaria de faenas.",
  );
  await page.getByRole("button", { name: "Guardar oferta técnica" }).click();
  await expect(page.getByLabel("Mensaje")).toBeEnabled();
  await page.getByRole("button", { name: "Confirmar precios" }).click();
  await page
    .getByRole("button", { name: "Pedir ambas revisiones" })
    .click({ timeout: 10000 });
  await expect(page.getByLabel("Mensaje")).toBeEnabled({ timeout: 15000 });
  await openTab(page, "Oferta");
  const send = page.getByRole("button", { name: "Enviar oferta" });
  await expect(send).toBeDisabled();
  await page
    .getByRole("checkbox", { name: /Reconozco/ })
    .check({ timeout: 5000 });
  await send.click();
  await expect(
    page.getByText("Oferta enviada el", { exact: false }),
  ).toBeVisible();
}

test("Las Condes: KAI rebuilds and publishes the Licitación, and the supplier chooses the same id and delivers a reviewed offer to the same buyer", async ({
  browser,
}) => {
  test.setTimeout(240000);
  const errors: string[] = [];

  // Comprador: the documents are the only input.
  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  buyer.on("pageerror", (error) => errors.push(error.message));
  await signUp(buyer, "Comprador");
  await newChat(buyer);
  // A message carries up to three files, so the acta goes in a second one.
  await say(buyer, "Recompra de la licitación 2345-96-LR26.", pdfs.slice(0, 3));
  await say(buyer, "Te adjunto el acta de adjudicación.", pdfs.slice(3));
  await expect(buyer.getByText(/Reconstruí la Ficha desde 4 PDF/)).toBeVisible({
    timeout: 30000,
  });
  const buyerConversation = conversationOf(buyer);
  const draft = await tenderOf(buyerConversation);
  expect(draft?.status).toBe("draft");

  await say(
    buyer,
    "Confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.",
  );
  await expect(
    buyer.getByText(/Registré los montos que confirmaste/),
  ).toBeVisible();

  // KAI: the Bases and the Anexos come from the conversation.
  await say(buyer, "Termina las Bases y los Anexos.");
  // OT 04: the buyer costs the Partidas and orders the Tramo and Cronograma.
  await say(
    buyer,
    "Revisa los precios de las Partidas.",
    lasCondesPriceUploads(),
  );
  // K6: the person confirms each price the study proposes, by its mean.
  for (const [id, price] of [
    ["ayudante-cauces", 45000],
    ["sacos", 320],
    ["camion", 120000],
    ["desbrozadora", 94000],
    ["ayudante-rejillas", 45000],
  ] as const)
    await say(buyer, "APU precio " + id + " " + price);
  await say(
    buyer,
    "Calcula el tramo y el cronograma para publicar el 21-12-2026, sin gran complejidad, y adjudicar el 15-03-2027.",
  );
  await say(buyer, "Prepara la versión para publicar.");

  const bell = buyer.getByRole("banner").getByRole("button", {
    name: /acciones urgentes/i,
  });
  await expect(bell).toHaveAccessibleName(/5/);
  await bell.click();
  const panel = buyer.getByRole("tabpanel", { name: /Acciones urgentes/i });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: /Publicar/ })).toHaveCount(0);
  await buyer.getByLabel("Monto en pesos").fill("350000000");
  await buyer.getByRole("button", { name: "Guardar monto" }).click();
  await expect(buyer.getByText("$350.000.000 CLP")).toBeVisible();
  await expect(
    buyer.getByRole("checkbox", { name: /Confirmo/ }),
  ).not.toBeChecked();
  // The person writes the guarantees and fines the drafting left to Legal.
  for (const [title, wording] of [
    [
      "Garantía de seriedad de la oferta",
      "No se exige garantía de seriedad de la oferta.",
    ],
    [
      "Garantía de fiel cumplimiento",
      "Garantía de fiel cumplimiento del 5% del precio neto del contrato, vigente hasta 60 días hábiles después de su término.",
    ],
    [
      "Multas",
      "Multa de 1 UTM por cada día de atraso, aplicada previa notificación y descargos, con tope del 10% del precio neto del contrato.",
    ],
  ] as const) {
    const form = buyer.getByRole("form", { name: title, exact: true });
    await writeDocument(buyer, title, wording, form);
    await form.getByRole("button", { name: "Guardar cláusula" }).click();
    await expect(form).toHaveCount(0);
  }
  // K13: the person defines the rubric of the technical Criterio.
  const rubric = buyer.getByRole("form", {
    name: "Pauta de la Propuesta técnica",
  });
  for (const [section, points, evidence] of [
    ["metodologia", "60", "la secuencia de faenas por quebrada"],
    ["seguridad", "40", "las medidas de control por faena"],
  ] as const) {
    await rubric.locator("#points-" + section).fill(points);
    await rubric.locator("#evidence-" + section).fill(evidence);
  }
  await rubric.getByRole("button", { name: "Guardar pauta" }).click();
  await expect(rubric).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(bell).toHaveAccessibleName(/1/);
  await openTab(buyer, "Ficha");
  await buyer.getByRole("link", { name: "Revisión final" }).click();
  await expect(
    buyer.getByRole("button", { name: "Publicar Licitación" }),
  ).toBeDisabled();
  await expect(buyer.getByRole("checkbox", { name: /Confirmo/ })).toBeEnabled();
  // K13: the person rewrites the proposed tie-break rule.
  const rule = buyer.getByRole("form", { name: "Regla de desempate" });
  const wording =
    "En caso de empate, se adjudica a la oferta con mayor puntaje en Propuesta técnica y, si persiste, a la ingresada primero en el portal.";
  await writeDocument(buyer, "Regla de desempate", wording, rule);
  await rule.getByRole("button", { name: "Guardar desempate" }).click();
  await expect(rule.getByText(wording, { exact: true })).toBeVisible();
  await expect(
    rule.getByRole("button", { name: "Guardar desempate" }),
  ).toBeDisabled();
  // K5: the server refuses publishing before the person confirms the amount,
  // and the draft keeps every write above.
  const [{ amountVersion }] = await db
    .select({ amountVersion: tenders.amountVersion })
    .from(tenders)
    .where(eq(tenders.conversationId, buyerConversation));
  const early = await buyer.request.post(
    "/api/conversations/" + buyerConversation + "/publish",
    {
      headers: { origin: new URL(buyer.url()).origin },
      data: { version: amountVersion },
    },
  );
  expect(early.status()).toBe(422);
  expect((await tenderOf(buyerConversation)).status).toBe("draft");
  await buyer.getByRole("checkbox", { name: /Confirmo/ }).check();
  await buyer.getByRole("button", { name: "Confirmar monto" }).click();
  await expect(
    buyer.getByText("Monto confirmado.", { exact: true }),
  ).toBeVisible();
  await expect(
    buyer.getByText("Aún hay requisitos pendientes para publicar"),
    "KAI completes the Ficha, the Bases and the Anexos from the conversation",
  ).toHaveCount(0);
  const download = buyer.waitForEvent("download");
  await buyer
    .getByRole("link", { name: "Descargar bases y anexos en Word" })
    .click();
  const doc = await download;
  expect(doc.suggestedFilename()).toBe("bases-y-anexos.docx");
  expect(await doc.failure()).toBeNull();
  const publish = buyer.getByRole("button", { name: "Publicar Licitación" });
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect
    .poll(async () => (await tenderOf(buyerConversation)).status)
    .toBe("published");
  const published = await tenderOf(buyerConversation);
  expect(published.id).toBe(draft.id);

  // Oferente: an independent session chooses the Licitación by that same id.
  const supplierContext = await browser.newContext();
  const supplier = await supplierContext.newPage();
  supplier.on("pageerror", (error) => errors.push(error.message));
  const email = await signUp(supplier, "Proveedor", "Oferente de prueba");
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-company.ts", email], {
    stdio: "pipe",
  });
  await openAccount(supplier);
  await supplier.getByRole("link", { name: "Licitaciones" }).click();
  await supplier.getByLabel("Región").fill("");
  await supplier.getByRole("button", { name: "Filtrar" }).click();
  await expect(supplier).toHaveURL(/\/tenders\?.*region=/);
  // The supplier picks the Licitación by the id KAI published.
  const listed = supplier
    .getByRole("listitem")
    .filter({ hasText: published.id });
  await expect(listed).toHaveCount(1);
  await listed.getByRole("button", { name: "Preparar oferta" }).click();
  await expect(
    supplier.getByText("Evalúa si me conviene participar en esta licitación."),
  ).toBeVisible();
  await expect(supplier.getByText(/^Recomendación: /)).toBeVisible({
    timeout: 30000,
  });
  const supplierConversation = conversationOf(supplier);
  const offerUrl = `/api/conversations/${supplierConversation}/offer`;
  const first = offerView.parse(
    await (await supplier.request.get(offerUrl)).json(),
  );
  expect(first.tender.id).toBe(published.id);

  // Bob: the draft, with the price still for the person to confirm.
  await say(
    supplier,
    "Prepara el borrador. Estimo 0,02 horas de camión por m2.",
  );
  await openTab(supplier, "Oferta");
  await expect(
    supplier.getByText("Precio por confirmar").first(),
  ).toBeVisible();
  await expect(
    supplier.getByRole("button", { name: "Enviar oferta" }),
  ).toBeDisabled();

  // The supplier's own edit survives reopening the Oferta.
  const identification = supplier
    .getByRole("article")
    .filter({ hasText: "Identificación del oferente" });
  await identification.getByLabel("Teléfono").fill("+56 9 2222 2222");
  await supplier.getByRole("button", { name: "Guardar anexos" }).click();
  await expect(supplier.getByLabel("Mensaje")).toBeEnabled();

  // Choosing again reopens the same Oferta, still a draft.
  await openAccount(supplier);
  await supplier.getByRole("link", { name: "Licitaciones" }).click();
  // A chosen Licitación links to its Oferta instead of offering a new one.
  await listed.getByRole("link", { name: "Abrir oferta" }).click();
  await expect(supplier).toHaveURL(new RegExp("id=" + supplierConversation));
  const again = offerView.parse(
    await (await supplier.request.get(offerUrl)).json(),
  );
  expect([again.id, again.status]).toEqual([first.id, "draft"]);
  await openTab(supplier, "Oferta");
  await expect(
    supplier
      .getByRole("article")
      .filter({ hasText: "Identificación del oferente" })
      .getByLabel("Teléfono"),
  ).toHaveValue("+56 9 2222 2222");

  await completeGeneratedOffer(supplier);
  await buyer.goto("/received");
  const received = buyer.locator('article[data-offer-id="' + first.id + '"]');
  await expect(received).toContainText("Inspección diaria de faenas.");
  await expect(received).toContainText("2023-01-01");
  await expect(received).toContainText("Camión tolva");
  await expect(received).not.toContainText("Verifica el margen");

  // Control: another account neither reads the Oferta nor the buyer's chat.
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await signUp(other, "Proveedor");
  expect(
    (
      await other.request.get(
        "/api/conversations/" + buyerConversation + "/bases.docx",
      )
    ).status(),
  ).toBe(404);
  expect((await other.request.get(offerUrl)).status()).toBe(404);
  expect(
    (
      await other.request.get("/api/conversations/" + buyerConversation)
    ).status(),
  ).toBe(404);

  expect(errors).toEqual([]);
  await Promise.all(
    [buyerContext, supplierContext, otherContext].map((context) =>
      context.close(),
    ),
  );
});
