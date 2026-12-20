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
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { conversations, tenders } from "../src/server/schema";
import { saveCompanyProfile } from "../src/server/company-store";
import {
  offerOfConversation,
  offerView,
  openOffer,
} from "../src/server/offer-thread";
import { runTurn } from "../src/server/agent";
import { profiles } from "../src/profile";
import { demoCompany } from "../src/offers/demo-company";
import type { CompanyProfile } from "../src/offers/company";
import type { Evidence } from "../src/offers/viability";
import { citationIssues } from "./live-evidence";
import {
  DEMO_BUYER,
  DEMO_PUBLISHED_AT,
  DEMO_TENDER_ID,
  demoTender,
} from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION, tenderDocument } from "../src/tenders/schema";
import { fakeModel, type ModelRequest } from "./fake-model";

const evidence: Evidence[] = [
  { requisiteId: "r1", facts: ["identity.legalName"] },
  {
    requisiteId: "r2",
    facts: ["experience.e1", "experience.e2", "experience.e3"],
  },
  { requisiteId: "r3", facts: ["machinery.m1", "machinery.m2"] },
];

const analysts = {
  "legal-analyst": "analista legal de Bob",
  "financial-analyst": "analista financiero de Bob",
  "technical-analyst": "analista técnico de Bob",
} as const;
type Analyst = keyof typeof analysts;

const reasons: Record<Analyst, string> = {
  "legal-analyst": "Viable con pendientes: el F30 vence antes del cierre.",
  "financial-analyst":
    "Viable con pendientes: el presupuesto cae en el rango de la empresa.",
  "technical-analyst":
    "Viable con pendientes: la Ficha muestra experiencia y maquinaria por confirmar.",
};

const analystOf = (request: ModelRequest) =>
  (Object.keys(analysts) as Analyst[]).find((name) =>
    request.system.includes(analysts[name]),
  );
const called = (request: ModelRequest) =>
  request.messages.flatMap(
    (message) => message.tool_calls?.map((call) => call.function.name) ?? [],
  );

function expectViabilityTools(request: ModelRequest) {
  expect(request.tools).toEqual([
    "cite",
    "delegate",
    "findTenders",
    "readOffer",
    "readPages",
    "searchPages",
  ]);
}

// Bob delegates to `delegated` in one reply, reads the Oferta and answers; each
// analyst reads, assesses and records its own area, in that order.
const script =
  (delegated: Analyst[], reply: string) => (request: ModelRequest) => {
    const analyst = analystOf(request);

    if (!analyst) {
      const done = called(request);

      if (!done.includes("delegate"))
        return {
          calls: delegated.map((subagent) => ({
            call: "delegate",
            args: { subagent, task: "Evaluá tu área de la Viabilidad." },
          })),
        };

      return done.includes("readOffer")
        ? { text: reply }
        : { call: "readOffer", args: {} };
    }

    const done = called(request);
    const steps = [
      { call: "readTender", args: {} },
      { call: "readCompanyProfile", args: {} },
      { call: "assessViability", args: { evidence } },
      {
        call: "recordViability",
        args: { evidence, reason: reasons[analyst] },
      },
    ];

    return (
      steps.find((step) => !done.includes(step.call)) ?? {
        text: "Informe para Bob: " + reasons[analyst],
      }
    );
  };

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
      text: "¿Me conviene participar?",
      history: [],
      files: [],
      artifact: null,
    },
    profiles.bob,
    AbortSignal.timeout(20000),
    () => {},
    "live",
  );

const all = Object.keys(analysts) as Analyst[];

// Another published tender, so a result of one tender can be told from another's.
async function anotherTender() {
  const id = crypto.randomUUID();

  await db.insert(tenders).values({
    id,
    ownerId: DEMO_BUYER.id,
    status: "published",
    schemaVersion: TENDER_SCHEMA_VERSION,
    data: tenderDocument.parse({
      ...demoTender,
      general: { ...demoTender.general, name: "Otra licitación de ejemplo" },
      budget: { available: 150000000 },
    }),
    publishedAt: new Date(DEMO_PUBLISHED_AT),
  });

  return id;
}

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$client.end());

describe("Bob evaluates the chosen tender by area", () => {
  it("delegates the three areas at once and each analyst records only its own", async () => {
    const ownerId = await supplierWith(demoCompany);
    const { conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });
    const requests = fakeModel(script(all, "Participar con pendientes."));

    expect((await turn(conversationId, ownerId)).text).toBe(
      "Participar con pendientes.",
    );

    const view = await offerView(conversationId);
    const toolsOf = (analyst: Analyst) =>
      requests.find((request) => analystOf(request) === analyst)?.tools;
    const bob = requests.filter((request) => !analystOf(request));

    expect(view?.recommendation).toBe("participate-with-pending");
    expect(view?.data).toMatchObject({
      legalViability: {
        verdict: "viable-with-pending",
        reason: reasons["legal-analyst"],
      },
      economicViability: {
        verdict: "viable-with-pending",
        reason: reasons["financial-analyst"],
      },
      technicalViability: {
        verdict: "viable-with-pending",
        reason: reasons["technical-analyst"],
      },
    });
    // The live cases' check accepts every citation the app persists.
    expect(citationIssues(view!.data, view!.tender, demoCompany)).toEqual([]);
    // The legal area cites only legal checks, whatever the analyst mapped.
    expect(
      view?.data.legalViability?.citations.map((check) => check.tender.path),
    ).toEqual([
      "schedule.closing",
      "schedule.closing",
      "schedule.closing",
      "requisites.r1",
    ]);
    // One reply carried the three delegations; Bob then read the Oferta.
    expect(bob).toHaveLength(3);
    expect(called(bob[1]).filter((name) => name === "delegate")).toHaveLength(
      3,
    );
    bob.forEach(expectViabilityTools);
    expect(toolsOf("legal-analyst")).toEqual([
      "assessViability",
      "fillAnnexes",
      "readCompanyProfile",
      "readTender",
      "recordDoubts",
      "recordViability",
    ]);
    expect(toolsOf("financial-analyst")).toEqual([
      "assessViability",
      "priceSupplies",
      "readApu",
      "readCompanyProfile",
      "readTender",
      "recordViability",
      "searchPrice",
    ]);
    expect(toolsOf("technical-analyst")).toEqual([
      "assessViability",
      "readApu",
      "readCompanyProfile",
      "readTender",
      "recordViability",
      "writeApuStructure",
      "writeTechnicalOffer",
    ]);
  });

  it("gives no recommendation while an area of the chosen tender is missing, whatever another tender holds", async () => {
    const ownerId = await supplierWith(demoCompany);
    const chosen = await openOffer({ tenderId: DEMO_TENDER_ID, ownerId });
    const other = await openOffer({ tenderId: await anotherTender(), ownerId });
    const readOffer: unknown[] = [];

    fakeModel((request) => {
      if (!analystOf(request) && called(request).at(-1) === "readOffer")
        readOffer.push(JSON.parse(request.messages.at(-1)?.content ?? "null"));
      return script(
        ["financial-analyst", "technical-analyst"],
        "Falta el área legal.",
      )(request);
    });
    await turn(chosen.conversationId, ownerId);

    fakeModel(script(["legal-analyst"], "Evalué lo legal."));
    await turn(other.conversationId, ownerId);

    const view = await offerView(chosen.conversationId);

    expect(readOffer).toEqual([
      expect.objectContaining({ recommendation: null }),
    ]);
    expect(view?.recommendation).toBeNull();
    expect(view?.data.legalViability).toBeUndefined();
    expect(
      view?.data.economicViability?.citations.find(
        (check) => check.tender.path === "budget.available",
      )?.tender.quote,
    ).toBe("CLP 480.000.000");
    expect(
      (await offerView(other.conversationId))?.data.legalViability,
    ).toBeDefined();

    fakeModel(script(["legal-analyst"], "Evalué lo legal."));
    await turn(chosen.conversationId, ownerId);

    expect((await offerView(chosen.conversationId))?.recommendation).toBe(
      "participate-with-pending",
    );
  });

  it("records a tender outside the company's regions as not viable in the technical area", async () => {
    const ownerId = await supplierWith({
      ...demoCompany,
      regions: ["Región de Aysén"],
    });
    const { conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });

    fakeModel(script(all, "No participar."));
    await turn(conversationId, ownerId);

    const view = await offerView(conversationId);

    expect(view?.recommendation).toBe("decline");
    expect(view?.data.technicalViability?.verdict).toBe("not-viable");
    expect(view?.data.technicalViability?.citations).toContainEqual({
      status: "unmet",
      tender: { path: "general.buyer.region", quote: "Región Metropolitana" },
      company: { path: "regions", quote: "Región de Aysén" },
    });
  });

  it("leaves a conversation without an Oferta untouched and tells each analyst why", async () => {
    const ownerId = await supplierWith(demoCompany);
    const [row] = await db
      .insert(conversations)
      .values({ userId: ownerId })
      .returning();
    const requests = fakeModel(script(all, "Elegí una licitación."));

    await turn(row.id, ownerId);

    const firstReplies = all.map(
      (analyst) =>
        requests
          .filter((request) => analystOf(request) === analyst)
          .flatMap((request) => request.messages)
          .find((message) => message.role === "tool")?.content,
    );

    expect(firstReplies).toEqual(
      all.map(() => expect.stringContaining("no tiene una Oferta")),
    );
    expect(await offerOfConversation(row.id)).toBeNull();
  });
});
