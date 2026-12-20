import "dotenv/config";
import { execFileSync } from "node:child_process";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "../src/server/db";
import { offers } from "../src/server/schema";
import { writeTechnicalOffer } from "../src/profile/bob/tools";
import { paidCalls } from "../src/server/paid";
import { RunTrace } from "../src/server/trace";
import { user } from "../src/server/auth-schema";
import { saveCompanyProfile } from "../src/server/company-store";
import { offerOfConversation, openOffer } from "../src/server/offer-thread";
import { submitOffer, writeOfferPart } from "../src/server/offer-store";
import { publicTender } from "../src/tenders/rules";
import { Rejected } from "../src/tenders/rules";
import { runTurn } from "../src/server/agent";
import { profiles } from "../src/profile";
import { demoCompany } from "../src/offers/demo-company";
import type { CompanyProfile } from "../src/offers/company";
import type { AnnexFill } from "../src/offers/fill";
import { DEMO_TENDER_ID, demoTender } from "../src/tenders/demo";
import { answered, fakeModel, type ModelRequest } from "./fake-model";
import { priced, structures } from "./complete-offer";

const fills: AnnexFill[] = [
  {
    annexId: "anexo-1",
    fieldId: "razon-social",
    from: "ficha",
    path: "identity.legalName",
  },
  { annexId: "anexo-1", fieldId: "rut", from: "ficha", path: "identity.rut" },
  {
    annexId: "anexo-1",
    fieldId: "representante",
    from: "ficha",
    path: "identity.legalRepresentative",
  },
  {
    annexId: "anexo-2",
    fieldId: "obras",
    from: "ficha-rows",
    list: "experience",
    columns: {
      mandante: "client",
      obra: "service",
      termino: "finishedOn",
    },
  },
  {
    annexId: "anexo-3",
    fieldId: "plazo-dias",
    from: "pending",
    reason: "Lo decide la persona.",
  },
];
const sections = [
  {
    sectionId: "metodologia",
    text: "Limpieza por quebrada, de aguas arriba a aguas abajo.",
  },
  {
    sectionId: "seguridad",
    pending: "Falta el plan de prevención de la empresa.",
  },
];
const doubts = ["¿El Anexo de ubicaciones fija la frecuencia por quebrada?"];

const isLegal = (request: ModelRequest) =>
  request.system.includes("analista legal de Bob");
const isTechnical = (request: ModelRequest) =>
  request.system.includes("analista técnico de Bob");
const called = (request: ModelRequest) =>
  request.messages.flatMap(
    (message) => message.tool_calls?.map((call) => call.function.name) ?? [],
  );

const next = (request: ModelRequest, steps: { call: string; args: object }[]) =>
  steps.find((step) => !called(request).includes(step.call)) ?? {
    text: "Informe para Bob: falta el RUT.",
  };

// Bob delegates both areas in one reply; Legal fills and lists its doubts,
// Técnica drafts the technical offer.
function script(request: ModelRequest) {
  if (isLegal(request))
    return next(request, [
      { call: "readTender", args: {} },
      { call: "readCompanyProfile", args: {} },
      { call: "fillAnnexes", args: { fills } },
      { call: "recordDoubts", args: { doubts } },
    ]);

  if (isTechnical(request))
    return next(request, [
      { call: "readTender", args: {} },
      { call: "writeTechnicalOffer", args: { sections } },
    ]);

  return answered(request)
    ? { text: "Completé los anexos. Falta el RUT en tu Ficha de empresa." }
    : {
        calls: [
          {
            call: "delegate",
            args: { subagent: "legal-analyst", task: "Completá los Anexos." },
          },
          {
            call: "delegate",
            args: {
              subagent: "technical-analyst",
              task: "Redactá la oferta técnica.",
            },
          },
        ],
      };
}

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

const turn = (conversationId: string, ownerId: string) =>
  runTurn(
    {
      conversationId,
      ownerId,
      text: "Completá los anexos y la oferta técnica.",
      history: [],
      files: [],
      artifact: null,
    },
    profiles.bob,
    AbortSignal.timeout(20000),
    () => {},
    "live",
  );

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$client.end());

describe("Bob completes the Oferta through Legal and Técnica", () => {
  it("leaves a datum the Ficha lacks as a Pendiente that blocks sending", async () => {
    const { identity, ...rest } = demoCompany;
    const ownerId = await supplierWith({
      ...rest,
      identity: { legalName: identity.legalName },
    });
    const { offerId, conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });
    const requests = fakeModel(script);

    await turn(conversationId, ownerId);

    const offer = await offerOfConversation(conversationId);

    expect(offer?.data.annexes?.["anexo-1"]).toEqual({
      "razon-social": identity.legalName,
      rut: {
        pending: {
          role: "bidder",
          reason: "La Ficha de empresa no tiene identity.rut.",
        },
      },
      representante: {
        pending: {
          role: "bidder",
          reason: "La Ficha de empresa no tiene identity.legalRepresentative.",
        },
      },
    });
    expect(offer?.data.technical).toEqual({
      metodologia: sections[0].text,
      seguridad: {
        pending: { role: "bidder", reason: sections[1].pending },
      },
    });
    expect(offer?.data.doubts).toEqual(doubts);

    const refused = await submitOffer({
      id: offerId,
      ownerId,
      baseRevision: 3,
      actor: "user",
    }).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(Rejected);
    expect(
      refused instanceof Rejected && refused.issues.map((issue) => issue.path),
    ).toContain("annexes.anexo-1.rut");
    expect(requests.filter(isLegal).flatMap(called)).not.toContain(
      "writeTechnicalOffer",
    );
  });

  it("refuses a technical section the tender does not publish, as data Técnica can fix", async () => {
    const ownerId = await supplierWith(demoCompany);
    const { conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });
    const requests = fakeModel((request) => {
      if (!isTechnical(request)) return script(request);

      return called(request).includes("writeTechnicalOffer")
        ? { text: "Informe para Bob: sección rechazada." }
        : {
            call: "writeTechnicalOffer",
            args: { sections: [{ sectionId: "anexo-x", text: "Texto." }] },
          };
    });

    await turn(conversationId, ownerId);

    const replies = requests
      .filter(isTechnical)
      .flatMap((request) => request.messages)
      .filter((message) => message.role === "tool")
      .map((message) => message.content);

    expect(replies[0]).toContain("technical.anexo-x");
    expect((await offerOfConversation(conversationId))?.data.technical).toBe(
      undefined,
    );
  });
});

// Resolves once some session waits for a row lock.
async function lockWaited() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const { rows } = await db.execute(
      sql`select 1 from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`,
    );
    if (rows.length > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("No write waited for the Oferta.");
}

describe("an analyst's write that waits for the Oferta", () => {
  it("keeps what the person saved meanwhile", async () => {
    const ownerId = await supplierWith(demoCompany);
    const { offerId, conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    let hold = () => {};
    const holding = new Promise<void>((resolve) => (hold = resolve));

    // The person's save holds the Oferta while Técnica's write arrives.
    const person = db.transaction(async (tx) => {
      await tx
        .select()
        .from(offers)
        .where(eq(offers.id, offerId))
        .for("update");
      hold();
      await released;
      await tx
        .update(offers)
        .set({ data: { technical: { metodologia: "De la persona." } } })
        .where(eq(offers.id, offerId));
    });
    await holding;

    const writing = writeTechnicalOffer.run(
      { sections: [{ sectionId: "seguridad", text: "De Bob." }] },
      {
        signal: AbortSignal.timeout(10000),
        caller: { agent: "bob", subagent: "technical-analyst" },
        conversation: { id: conversationId, ownerId },
        files: [],
        paid: paidCalls(
          new RunTrace("run", "bob", "gpt-test"),
          undefined,
          "technical-analyst",
          new Map(),
        ),
      },
    );
    await lockWaited();
    release();
    await person;
    await writing;

    expect((await offerOfConversation(conversationId))?.data.technical).toEqual(
      { metodologia: "De la persona.", seguridad: "De Bob." },
    );
  });
});

describe("sending an Oferta that only lacks the RUT", () => {
  it("is refused for that Pendiente alone, and goes once the person fills it", async () => {
    const ownerId = await supplierWith(demoCompany);
    const { offerId } = await openOffer({ tenderId: DEMO_TENDER_ID, ownerId });
    const tender = publicTender(demoTender);
    const unitPrice = 1000;
    const save = (write: Parameters<typeof writeOfferPart>[0]["write"]) =>
      writeOfferPart({ id: offerId, ownerId, writer: "user", write });

    await save({
      part: "annexes",
      value: {
        "anexo-1": {
          "razon-social": "Empresa de ejemplo",
          rut: { pending: { role: "bidder", reason: "Falta el RUT." } },
          representante: "Representante de ejemplo",
        },
        "anexo-2": {
          obras: [
            {
              mandante: "Municipalidad",
              obra: "Limpieza de cauces",
              termino: "2025-11-30",
            },
          ],
          maquinaria: [
            { equipo: "Retroexcavadora", cantidad: 2, propia: true },
          ],
        },
        "anexo-3": {
          "plazo-dias": 10,
          "acepta-bases": true,
        },
      },
    });
    await save({
      part: "technical",
      value: Object.fromEntries(
        tender.technicalOffer.map((section) => [section.id, "Texto."]),
      ),
    });
    await save({ part: "apu", value: structures(tender) });
    await save({
      part: "economic",
      value: Object.fromEntries(
        tender.items.map((item) => [item.id, priced(unitPrice)]),
      ),
    });

    const refused = await submitOffer({
      id: offerId,
      ownerId,
      baseRevision: 4,
      actor: "user",
    }).catch((error: unknown) => error);

    expect(
      refused instanceof Rejected && refused.issues.map((issue) => issue.path),
    ).toEqual(["annexes.anexo-1.rut", "buyerReview", "bidderReview"]);

    await save((data) => ({
      part: "annexes",
      value: {
        ...data.annexes,
        "anexo-1": { ...data.annexes?.["anexo-1"], rut: "76.000.000-0" },
      },
    }));

    // Complete, it waits only for the two reviews of ADR 0033 (ADR 0052).
    const waiting = await submitOffer({
      id: offerId,
      ownerId,
      baseRevision: 5,
      actor: "user",
    }).catch((error: unknown) => error);
    expect(
      waiting instanceof Rejected && waiting.issues.map((issue) => issue.path),
    ).toEqual(["buyerReview", "bidderReview"]);
  });
});
