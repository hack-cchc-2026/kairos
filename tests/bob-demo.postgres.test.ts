import "dotenv/config";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { conversations, tenders } from "../src/server/schema";
import { saveCompanyProfile } from "../src/server/company-store";
import { offerView, openOffer } from "../src/server/offer-thread";
import { writeOfferPart } from "../src/server/offer-store";
import { runTurn, type Input } from "../src/server/agent";
import { profiles } from "../src/profile";
import { demoCompany } from "../src/offers/demo-company";
import type { CompanyProfile } from "../src/offers/company";
import { missingSections } from "../src/tenders/prepare-bases";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { DEMO_TENDER_ID, demoTender } from "../src/tenders/demo";

async function supplierWith(company: CompanyProfile) {
  const id = crypto.randomUUID();

  await db.insert(user).values({
    id,
    name: "Oferente de prueba",
    email: id + "@example.invalid",
    role: "supplier",
  });
  await saveCompanyProfile(id, company);

  return id;
}

// A turn of Bob without a model, as AGENT_MODE=demo runs it.
async function turn(conversationId: string, ownerId: string, text: string) {
  const activity: string[] = [];
  const result = await runTurn(
    {
      conversationId,
      ownerId,
      text,
      history: [],
      files: [],
      artifact: null,
    },
    profiles.bob,
    AbortSignal.timeout(20000),
    (event) => {
      if (event.type === "activity") activity.push(event.label);
    },
    "demo",
  );

  return { text: result.text, activity };
}

async function chosen(company: CompanyProfile = demoCompany) {
  const ownerId = await supplierWith(company);
  const { conversationId, offerId } = await openOffer({
    tenderId: DEMO_TENDER_ID,
    ownerId,
  });

  return { ownerId, conversationId, offerId };
}

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterAll(() => db.$client.end());

describe("Bob in demo mode", () => {
  it("evaluates nothing until the person chooses a tender", async () => {
    const ownerId = await supplierWith(demoCompany);
    const [row] = await db
      .insert(conversations)
      .values({ userId: ownerId })
      .returning();

    const { text, activity } = await turn(row.id, ownerId, "¿Me conviene?");

    expect(text).toContain("Elige una licitación en «Licitaciones publicadas»");
    expect(activity).toEqual([]);
  });

  it("reads a supplier attachment and edits only on request without an Oferta", async () => {
    const ownerId = await supplierWith(demoCompany);
    const [chat] = await db
      .insert(conversations)
      .values({ userId: ownerId })
      .returning();
    const quote = "Garantía de 24 meses.";
    const file = { id: "a", name: "plazo.txt", pages: [quote] };
    const ask = (text: string, artifact: Input["artifact"] = null) =>
      runTurn(
        {
          conversationId: chat.id,
          ownerId,
          text,
          history: [],
          files: [file],
          artifact,
        },
        profiles.bob,
        AbortSignal.timeout(10_000),
        () => {},
        "demo",
      );

    const attached = await ask("Resume la oferta del adjunto.");
    expect(attached.text).toContain(quote);
    expect(attached.refs).toEqual([{ attachmentId: file.id, page: 1, quote }]);
    expect(attached.draft).toBeUndefined();

    for (const request of [
      "Necesito un borrador de la oferta.",
      "Prepara un borrador de mi oferta en un documento editable",
      "Prepara un borrador para postular con el PDF",
      "Necesito un documento editable para presentar mi oferta.",
      "Según el PDF, prepara un borrador de la oferta.",
      "¿Me ayudas a preparar un borrador de la oferta con el PDF?",
      "segun el pdf prepara un borrador de la oferta",
    ]) {
      const offer = await ask(request);
      expect(offer.text, request).toContain("Elige una licitación");
      expect(offer.refs, request).toEqual([]);
      expect(offer.draft, request).toBeUndefined();
    }

    const initial = await ask("Prepará un borrador");
    if (!initial.draft) throw new Error(initial.text);
    const draft = {
      ...initial.draft,
      revision: 1,
      author: "assistant" as const,
      createdAt: new Date().toISOString(),
      documentId: crypto.randomUUID(),
    };
    const summary = await ask("Resume el adjunto", draft);
    expect(summary.refs).toEqual([{ attachmentId: file.id, page: 1, quote }]);
    expect(summary.draft).toBeUndefined();
    const edit = await ask("Agrega un párrafo al final.", draft);
    expect(edit.draft?.document.dataStream).toContain("Agrega un párrafo");
    for (const request of [
      "Quiero un borrador para mi oferta con el PDF.",
      "Resume el PDF y prepara mi oferta en un documento editable.",
      "Prepara un documento editable para participar según las bases.",
      "Prepara el borrador de la oferta.",
      "Prepara un borrador de la oferta",
      "Prepara el primer borrador de la oferta",
      "¿Me recomiendas que participe según el PDF?",
      "¿Me aconsejas participar según el PDF?",
    ]) {
      const bid = await ask(request, draft);
      expect.soft(bid.text, request).toContain("Elige una licitación");
      expect.soft(bid.draft, request).toBeUndefined();
      expect.soft(bid.refs, request).toEqual([]);
    }
  });

  it("prepares the selected Oferta even when asked for an editable document", async () => {
    const { ownerId, conversationId } = await chosen();
    const { text, activity } = await turn(
      conversationId,
      ownerId,
      "Prepara un borrador de mi oferta en un documento editable",
    );

    expect(text).toContain("Preparé un borrador básico de la Oferta");
    expect(activity).toContain("technical-analyst · writeTechnicalOffer");
    expect(
      (await offerView(conversationId))?.data.technical?.metodologia,
    ).toBeDefined();
  });

  it("evaluates the chosen tender with the three analysts and explains the computed recommendation", async () => {
    const { ownerId, conversationId } = await chosen();

    const { text, activity } = await turn(
      conversationId,
      ownerId,
      "Evalúa si me conviene participar en esta licitación.",
    );
    const view = await offerView(conversationId);

    expect(view?.recommendation).toBe("participate-with-pending");
    expect(view?.data.economicViability?.verdict).toBe("viable-with-pending");
    expect(view?.data.technicalViability?.verdict).toBe("viable-with-pending");
    expect(view?.data.legalViability?.reason).toContain(
      "renueva Certificado de cumplimiento de obligaciones laborales (F30), vence el 2027-01-10: vence antes del cierre",
    );
    expect(text).toContain("Recomendación: Participar con pendientes.");
    expect(text).toContain("Legal · Viable con pendientes");
    expect(new Set(activity)).toEqual(
      new Set([
        "legal-analyst · assessViability",
        "legal-analyst · recordViability",
        "financial-analyst · assessViability",
        "financial-analyst · recordViability",
        "technical-analyst · assessViability",
        "technical-analyst · recordViability",
      ]),
    );
    // Evaluating does not start the preparation.
    expect(view?.data.annexes).toBeUndefined();
    expect(view?.data.apu).toBeUndefined();
  });

  it("prepares an Anexo and a section, and asks for the yield before an APU", async () => {
    const { ownerId, conversationId } = await chosen();

    const { text } = await turn(
      conversationId,
      ownerId,
      "Prepara el borrador de la oferta.",
    );
    const view = await offerView(conversationId);

    expect(view?.data.annexes?.["anexo-1"]).toEqual({
      "razon-social": demoCompany.identity.legalName,
      rut: demoCompany.identity.rut,
      representante: demoCompany.identity.legalRepresentative,
      telefono: demoCompany.identity.phone,
    });
    expect(view?.data.annexes?.["anexo-2"]).toEqual({});
    expect(view?.data.technical?.metodologia).toBe(
      "Ejecutamos el servicio con la maquinaria acreditada: 3 × Camión tolva 10 m3, 2 × Retroexcavadora, 1 × Minicargador. Experiencia acreditada en Limpieza de cauces y quebradas; Roce y despeje de vegetación en taludes; Limpieza de canales de aguas lluvia.",
    );
    expect(view?.data.technical?.seguridad).toBeUndefined();
    expect(view?.data.apu).toBeUndefined();
    expect(text).toContain("necesito el rendimiento");
  });

  it("structures and prices one Partida from the yield the person states and the Ficha rate, leaving the price to confirm", async () => {
    const { ownerId, conversationId } = await chosen();

    const { text, activity } = await turn(
      conversationId,
      ownerId,
      "Prepara el borrador. Estimo 0,02 horas de camión por m2.",
    );
    const view = await offerView(conversationId);
    const [p1, p2] = view?.tender.items ?? [];

    expect(view?.data.apu).toEqual({
      p1: {
        supplies: [
          {
            id: "s1",
            kind: "equipment",
            description: "Hora de camión tolva propio, con combustible",
            unit: "hora",
            yield: 0.02,
          },
        ],
      },
    });
    expect(view?.data.economic?.p1).toMatchObject({
      unitPrice: { pending: { role: "bidder" } },
      prices: { s1: { kind: "equipment", unit: "hora", amount: 38000 } },
      overheadPct: 15,
      profitPct: 10,
    });
    expect([p1?.quantity, p1?.unit, p2?.id]).toEqual([85000, "m2", "p2"]);
    expect(view?.data.economic?.p2).toBeUndefined();
    expect(text).toContain(
      "Finanzas propone CLP 950 por m2, con 15 % de gastos generales y 10 % de utilidad sobre el costo directo: CLP 80.750.000 en la Partida.",
    );
    expect(text).toContain("El precio queda por confirmar.");
    // Finanzas prices only after Técnica defined the Insumos.
    expect(
      activity.indexOf("financial-analyst · priceSupplies"),
    ).toBeGreaterThan(
      activity.indexOf("technical-analyst · writeApuStructure"),
    );
    expect(view?.status).toBe("draft");
  });

  it("leaves an Insumo the Ficha has no rate for without a price", async () => {
    const { ownerId, conversationId } = await chosen();

    const { text } = await turn(
      conversationId,
      ownerId,
      "Prepara el borrador con 0,5 horas de grúa horquilla por m3.",
    );
    const view = await offerView(conversationId);

    expect(view?.data.apu?.p2?.supplies[0]).toMatchObject({
      description: "Hora de grúa horquilla",
      unit: "hora",
      yield: 0.5,
    });
    expect(view?.data.economic?.p2?.prices?.s1).toEqual({
      pending: {
        role: "bidder",
        reason:
          "La Ficha de empresa no tiene una tarifa para Hora de grúa horquilla.",
      },
    });
    expect(text).toContain("Finanzas dejó el precio pendiente");
  });

  it("keeps what the person corrected when it prepares again, and the Partida once", async () => {
    const { identity, ...rest } = demoCompany;
    const { ownerId, conversationId, offerId } = await chosen({
      ...rest,
      identity: { ...identity, phone: undefined },
    });
    const prepare = "Prepara el borrador. Estimo 0,02 horas de camión por m2.";

    await turn(conversationId, ownerId, prepare);

    const first = await offerView(conversationId);
    expect(first?.data.annexes?.["anexo-1"]?.telefono).toEqual({
      pending: {
        role: "bidder",
        reason: "La Ficha de empresa no tiene identity.phone.",
      },
    });

    await writeOfferPart({
      id: offerId,
      ownerId,
      writer: "user",
      write: (data) => ({
        part: "annexes",
        value: {
          ...data.annexes,
          "anexo-1": {
            ...data.annexes?.["anexo-1"],
            telefono: "+56 9 1111 1111",
          },
        },
      }),
    });
    await writeOfferPart({
      id: offerId,
      ownerId,
      writer: "user",
      write: (data) => ({
        part: "technical",
        value: { ...data.technical, metodologia: "Plan de la persona." },
      }),
    });

    const { text } = await turn(conversationId, ownerId, prepare);
    const again = await offerView(conversationId);

    expect(again?.data.annexes?.["anexo-1"]?.telefono).toBe("+56 9 1111 1111");
    expect(again?.data.technical?.metodologia).toBe("Plan de la persona.");
    expect(Object.keys(again?.data.apu ?? {})).toEqual(["p1"]);
    expect(again?.data.apu?.p1?.supplies).toHaveLength(1);
    expect(again?.data.economic?.p1?.unitPrice).toEqual({
      pending: expect.objectContaining({ role: "bidder" }),
    });
    expect(again?.status).toBe("draft");
    expect(text).toContain("Técnica conservó la sección");
  });
});

it("prepares every matching Partida on explicit request and delegates both reports only when ready", async () => {
  const { ownerId, conversationId } = await chosen();
  const ask = (text: string) => turn(conversationId, ownerId, text);
  await ask("Evalúa");
  expect((await ask("Revisa la oferta")).text).toContain("Etapas");
  await ask(
    "Prepara todas las partidas. 0,02 horas de camión por m2; 0,03 horas de camión por m3; 1 hora de camión por un.",
  );
  const pending = await ask("¿Cómo va la oferta?");
  expect(pending.text).toContain("Por revisar · Oferta económica");
  expect(pending.text).not.toContain("Paso actual · Revisión del comité");
  expect(pending.activity).toEqual([]);
  const prepared = await offerView(conversationId);
  if (!prepared) throw new Error("Oferta missing");
  expect(Object.keys(prepared.data.apu ?? {}).sort()).toEqual([
    "p1",
    "p2",
    "p3",
    "p4",
  ]);
  expect(prepared.data.annexes?.["anexo-2"].obras).toHaveLength(3);
  expect(prepared.data.apu?.p3.supplies[0].yield).toBe(0.02);
  expect(prepared.data.apu?.p4.supplies[0].yield).toBe(1);
  const save = (write: Parameters<typeof writeOfferPart>[0]["write"]) =>
    writeOfferPart({ id: prepared.id, ownerId, writer: "user", write });
  await save({
    part: "technical",
    value: { ...prepared.data.technical, seguridad: "Plan propio" },
  });
  await save({
    part: "annexes",
    value: {
      ...prepared.data.annexes,
      "anexo-3": { "plazo-dias": 10, "acepta-bases": false },
    },
  });
  await save({
    part: "economic",
    value: Object.fromEntries(
      Object.entries(prepared.data.economic ?? {}).map(([id, item]) => [
        id,
        { ...item, unitPrice: 1000 },
      ]),
    ),
  });
  const ready = await ask("Plan de trabajo");
  expect(ready.text).toContain("5 de 8 pasos completados");
  expect(ready.text).toContain("Paso actual · Revisión del comité");
  const { activity } = await ask("Revisa la oferta");
  expect(activity).toContain("buyer-advocate · recordReview");
  expect(activity).toContain("bidder-advocate · recordReview");
  const reviewed = await offerView(conversationId);
  expect(reviewed).toMatchObject({
    status: "draft",
    data: {
      buyerReview: {
        findings: [
          {
            id: "bases",
            severity: "admissibility",
            evidence: [
              { path: "tender.annexes.2.fields.1" },
              { path: "offer.annexes.anexo-3.acepta-bases", quote: "false" },
            ],
          },
        ],
      },
      bidderReview: {
        findings: [
          {
            id: "margin",
            severity: "warning",
            evidence: [{ path: "offer.apu.p1" }, { path: "offer.economic.p1" }],
          },
        ],
      },
    },
  });
  const status = await ask("¿Qué falta para enviar mi oferta?");
  expect(status.text).toContain("7 de 8 pasos completados");
  expect(status.text).toContain("1 hallazgo de admisibilidad");
  expect(status.text).not.toContain("Nada bloquea");
  await save({
    part: "technical",
    value: { ...prepared.data.technical, seguridad: "Plan corregido" },
  });
  const edited = await ask("¿Cómo vamos?");
  expect(edited.text).toContain("5 de 8 pasos completados");
  expect(edited.text).toContain("Revisión vencida");
});

it("uses the generated tender's own annex numbers for equipment and experience", async () => {
  const buyer = crypto.randomUUID();
  await db.insert(user).values({
    id: buyer,
    name: "Comprador",
    email: buyer + "@example.invalid",
    role: "buyer",
  });
  const { items, requirement } = demoTender;
  const annexes = missingSections({ items, requirement })?.find(
    (w) => w.part === "annexes",
  )?.value;
  if (!annexes) throw new Error("Missing generated annexes");
  const [tender] = await db
    .insert(tenders)
    .values({
      ownerId: buyer,
      status: "published",
      publishedAt: new Date(),
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: { ...demoTender, annexes },
    })
    .returning({ id: tenders.id });
  const ownerId = await supplierWith(demoCompany);
  const { conversationId } = await openOffer({ ownerId, tenderId: tender.id });
  await turn(
    conversationId,
    ownerId,
    "Prepara todas las partidas. 0,02 horas de camión por m2.",
  );
  const prepared = await offerView(conversationId);
  expect(prepared?.data.annexes).toMatchObject({
    "anexo-3": {
      maquinaria: expect.arrayContaining([
        expect.objectContaining({ equipo: "Camión tolva 10 m3" }),
      ]),
    },
    "anexo-2": {
      "servicios-similares": expect.arrayContaining([
        expect.objectContaining({ termino: "2025-11-30" }),
      ]),
    },
    "anexo-1": { "rut-representante": { pending: { role: "bidder" } } },
  });
});
