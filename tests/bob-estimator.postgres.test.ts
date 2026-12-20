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
import { saveCompanyProfile } from "../src/server/company-store";
import { offerOfConversation, openOffer } from "../src/server/offer-thread";
import { writeOfferPart } from "../src/server/offer-store";
import { runTurn } from "../src/server/agent";
import { RunTrace } from "../src/server/trace";
import { profiles } from "../src/profile";
import { demoCompany } from "../src/offers/demo-company";
import { economicLines } from "../src/offers/pricing";
import { santiagoDay } from "../src/offers/viability";
import { publicTender } from "../src/tenders/rules";
import { DEMO_TENDER_ID, demoTender } from "../src/tenders/demo";
import { z } from "zod";
import { fakeModel, type ModelRequest } from "./fake-model";
import { priced, structureOf } from "./complete-offer";

const url = "https://ferreteria.example/saco-120";
const isTechnical = (request: ModelRequest) =>
  request.system.includes("analista técnico de Bob");
const isFinancial = (request: ModelRequest) =>
  request.system.includes("analista financiero de Bob");
const called = (request: ModelRequest) =>
  request.messages.flatMap(
    (message) => message.tool_calls?.map((call) => call.function.name) ?? [],
  );
type Quote = Record<string, unknown>;
const lastResult = <T extends z.ZodType>(request: ModelRequest, schema: T) =>
  schema.parse(JSON.parse(request.messages.at(-1)?.content ?? "null"));
const found = z.object({ quote: z.record(z.string(), z.unknown()) });
const refusal = z.object({
  refused: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })),
});
const fromFicha = (costId: string) => ({ from: "ficha", costId });
const labor = (yieldPerUnit: number) => ({
  id: "s1",
  kind: "labor",
  description: "Jornal de operario de limpieza",
  unit: "día",
  yield: yieldPerUnit,
});

// The structure technical-analyst writes: Insumos, units and yields, no prices.
const structure = [
  {
    itemId: "p1",
    supplies: [
      labor(0.004),
      {
        id: "s2",
        kind: "material",
        description: "Saco de basura 120 L",
        unit: "un",
        yield: 0.05,
      },
    ],
  },
  {
    itemId: "p2",
    supplies: [
      {
        id: "s1",
        kind: "equipment",
        description: "Hora de camión tolva propio",
        unit: "hora",
        yield: 0.05,
      },
    ],
  },
  { itemId: "p3", supplies: [labor(0.006)] },
  {
    itemId: "p4",
    supplies: [
      {
        id: "s1",
        kind: "material",
        description: "Rejilla de reposición",
        unit: "un",
        yield: 0.1,
      },
    ],
  },
];

// The prices financial-analyst writes for that structure, by Insumo id.
function prices(quote: Quote) {
  const markup = { overheadPct: 15, profitPct: 10 };
  return [
    {
      itemId: "p1",
      prices: [
        { supplyId: "s1", price: fromFicha("k1") },
        { supplyId: "s2", price: { from: "quote", quote } },
      ],
      ...markup,
    },
    {
      itemId: "p2",
      prices: [{ supplyId: "s1", price: fromFicha("k3") }],
      ...markup,
    },
    {
      itemId: "p3",
      prices: [{ supplyId: "s1", price: fromFicha("k1") }],
      ...markup,
    },
    {
      itemId: "p4",
      prices: [
        {
          supplyId: "s1",
          price: {
            from: "pending",
            reason: "No encontré un precio publicado.",
          },
        },
      ],
      ...markup,
    },
  ];
}

// Bob delegates the structure to technical-analyst and then the prices to
// financial-analyst. Técnica writes once per entry of `structured`; Finanzas
// reads the APU, searches p1 three times and prices once per entry of `priced`.
function script(
  priced: ((quote: Quote) => unknown)[],
  structured: unknown[] = [structure],
) {
  let quote: Quote = {};
  return (request: ModelRequest) => {
    if (isTechnical(request)) {
      const writes = called(request).filter(
        (name) => name === "writeApuStructure",
      ).length;
      return writes < structured.length
        ? { call: "writeApuStructure", args: { items: structured[writes] } }
        : { text: "Informe para Bob: estructura lista." };
    }
    if (isFinancial(request)) {
      const done = called(request);
      const searches = done.filter((name) => name === "searchPrice").length;
      const pricings = done.filter((name) => name === "priceSupplies").length;
      if (searches === 1 && pricings === 0)
        quote = lastResult(request, found).quote;
      if (!done.includes("readApu")) return { call: "readApu", args: {} };
      if (searches < 3)
        return {
          call: "searchPrice",
          args: { itemId: "p1", query: "Saco de basura 120 L" },
        };
      if (pricings < priced.length)
        return {
          call: "priceSupplies",
          args: { items: priced[pricings](quote) },
        };
      return { text: "Informe para Bob: falta el precio de p4." };
    }
    const delegated = called(request).filter((name) => name === "delegate");
    if (delegated.length === 0)
      return {
        call: "delegate",
        args: { subagent: "technical-analyst", task: "Definí el APU." },
      };
    if (delegated.length === 1)
      return {
        call: "delegate",
        args: { subagent: "financial-analyst", task: "Valorizá el APU." },
      };
    return { text: "Te dejé el APU de cada Partida para que confirmes." };
  };
}

async function supplierOffer() {
  const ownerId = crypto.randomUUID();
  await db.insert(user).values({
    id: ownerId,
    name: "Oferente de prueba",
    email: ownerId + "@example.invalid",
    role: "supplier",
  });
  await saveCompanyProfile(ownerId, demoCompany);
  return {
    ownerId,
    ...(await openOffer({ tenderId: DEMO_TENDER_ID, ownerId })),
  };
}

const turn = (conversationId: string, ownerId: string, trace: RunTrace) =>
  runTurn(
    {
      conversationId,
      ownerId,
      text: "Costeá la oferta.",
      history: [],
      files: [],
      artifact: null,
    },
    profiles.bob,
    AbortSignal.timeout(20000),
    () => {},
    "live",
    trace,
  );

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$client.end());

describe("Técnica structures each APU and Finanzas prices it", () => {
  it("builds each APU from the structure and sealed quotes or Ficha costs, and leaves each price for the person to confirm", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
    const { conversationId, ownerId } = await supplierOffer();
    const queries: string[] = [];
    fakeModel(script([prices]), (query) => {
      queries.push(query);
      return { amount: 1890, url };
    });
    const trace = new RunTrace("run", "bob", "gpt-test");

    await turn(conversationId, ownerId, trace);

    const offer = await offerOfConversation(conversationId);
    const today = santiagoDay(new Date());

    expect(offer?.data.apu?.p1).toEqual({ supplies: structure[0].supplies });
    expect(offer?.data.economic?.p1?.prices).toEqual({
      s1: {
        kind: "labor",
        unit: "día",
        amount: 42000,
        source: { kind: "user", correctedOn: today },
      },
      s2: {
        kind: "material",
        unit: "un",
        amount: 1890,
        source: { kind: "web", url, retrievedOn: today },
      },
    });
    expect(
      Object.values(offer?.data.economic ?? {}).map((entry) => entry.unitPrice),
    ).toEqual(
      Array(4).fill({
        pending: expect.objectContaining({ role: "bidder" }),
      }),
    );
    expect(
      economicLines(publicTender(demoTender), offer?.data).map((line) => [
        line.id,
        line.apuPrice,
        line.confirmed,
      ]),
    ).toEqual([
      ["p1", 328, false],
      ["p2", 2375, false],
      ["p3", 315, false],
      ["p4", null, false],
    ]);
    expect(queries).toHaveLength(2);
    expect(trace.feesUsd()).toBeCloseTo(0.02);
  });

  it("leaves the unit price uncomputed while Finanzas has not priced the structure, with the published quantity", async () => {
    const { conversationId, ownerId } = await supplierOffer();
    const reads: unknown[] = [];

    fakeModel((request) => {
      if (
        isTechnical(request) &&
        called(request).at(-1) === "writeApuStructure"
      )
        reads.push(JSON.parse(request.messages.at(-1)?.content ?? "null"));
      const delegated = called(request).filter((name) => name === "delegate");
      if (!isTechnical(request) && delegated.length > 0)
        return { text: "Estructura lista." };
      return script([])(request);
    });

    await turn(conversationId, ownerId, new RunTrace("run", "bob", "gpt-test"));

    expect(reads).toEqual([
      {
        kept: [],
        items: expect.arrayContaining([
          {
            itemId: "p1",
            quantity: 85000,
            unit: "m2",
            supplies: structure[0].supplies,
            apuPrice: null,
          },
        ]),
      },
    ]);
    expect(
      (await offerOfConversation(conversationId))?.data.economic,
    ).toBeUndefined();
  });

  it("keeps a Partida whose price the person already confirmed from both analysts, and says so", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
    const { conversationId, offerId, ownerId } = await supplierOffer();
    const confirmed = { ...priced(700), profitPct: 5 };
    const save = (write: Parameters<typeof writeOfferPart>[0]["write"]) =>
      writeOfferPart({ id: offerId, ownerId, writer: "user", write });
    await save({ part: "apu", value: { p1: structureOf() } });
    await save({ part: "economic", value: { p1: confirmed } });
    const run = script([prices]);
    const results: unknown[] = [];
    fakeModel(
      (request) => {
        const last = called(request).at(-1);
        if (last === "priceSupplies" || last === "writeApuStructure")
          results.push(JSON.parse(request.messages.at(-1)?.content ?? "null"));
        return run(request);
      },
      () => ({ amount: 1890, url }),
    );

    await turn(conversationId, ownerId, new RunTrace("run", "bob", "gpt-test"));

    const data = (await offerOfConversation(conversationId))?.data;
    expect(data?.apu?.p1).toEqual(structureOf());
    expect(data?.economic?.p1).toEqual(confirmed);
    expect(data?.economic?.p2?.unitPrice).toEqual({
      pending: expect.objectContaining({ role: "bidder" }),
    });
    expect(results).toEqual([
      expect.objectContaining({ kept: ["p1"] }),
      expect.objectContaining({ kept: ["p1"] }),
    ]);
  });

  it("drops a daily price once Técnica changes the Insumo to hours, and Finanzas cannot price it with the daily wage", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
    const { conversationId, ownerId } = await supplierOffer();
    const hourly = structure.map((item) =>
      item.itemId === "p3"
        ? { ...item, supplies: [{ ...labor(0.05), unit: "hora" }] }
        : item,
    );
    const refusals: z.infer<typeof refusal>[] = [];
    fakeModel(script([prices]), () => ({ amount: 1890, url }));
    await turn(conversationId, ownerId, new RunTrace("run", "bob", "gpt-test"));

    const before = await offerOfConversation(conversationId);
    expect(
      economicLines(publicTender(demoTender), before?.data)[2].apuPrice,
    ).toBe(315);

    const rerun = script([prices], [hourly]);
    fakeModel(
      (request) => {
        if (isFinancial(request) && called(request).at(-1) === "priceSupplies")
          refusals.push(lastResult(request, refusal));
        return rerun(request);
      },
      () => ({ amount: 1890, url }),
    );
    await turn(conversationId, ownerId, new RunTrace("run", "bob", "gpt-test"));

    const after = await offerOfConversation(conversationId);
    expect(after?.data.apu?.p3?.supplies[0].unit).toBe("hora");
    expect(
      economicLines(publicTender(demoTender), after?.data)[2].apuPrice,
    ).toBe(null);
    expect(after?.data.economic?.p3?.prices?.s1).toMatchObject({
      unit: "día",
      amount: 42000,
    });
    expect(refusals.map((refused) => refused.issues)).toEqual([
      [
        {
          path: "items.2.prices.0",
          message:
            "El costo k1 de la Ficha es de tipo labor y se paga por día: usalo con ese tipo y esa unidad.",
        },
      ],
    ]);
  });

  it("refuses a quote the model wrote, an Insumo the structure lacks, a Partida without structure and one the tender does not publish, storing nothing", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
    const { conversationId, ownerId } = await supplierOffer();
    const forged = (quote: Quote) => prices({ ...quote, amount: 990 });
    const unknownSupply = (quote: Quote) =>
      prices(quote).map((item) =>
        item.itemId === "p2"
          ? { ...item, prices: [{ supplyId: "s9", price: fromFicha("k3") }] }
          : item,
      );
    const added = (quote: Quote) => [
      ...prices(quote),
      {
        itemId: "p9",
        prices: [{ supplyId: "s1", price: fromFicha("k1") }],
        overheadPct: 0,
        profitPct: 0,
      },
    ];
    const run = script(
      [forged, unknownSupply, added, prices],
      [structure.filter((item) => item.itemId !== "p4")],
    );
    const refusals: z.infer<typeof refusal>[] = [];
    fakeModel(
      (request) => {
        if (isFinancial(request) && called(request).at(-1) === "priceSupplies")
          refusals.push(lastResult(request, refusal));
        return run(request);
      },
      () => ({ amount: 1890, url }),
    );

    await turn(conversationId, ownerId, new RunTrace("run", "bob", "gpt-test"));

    expect(refusals.map((refused) => refused.issues)).toEqual([
      [
        {
          path: "items.0.prices.1.price",
          message: "El precio publicado no viene de searchPrice.",
        },
      ],
      [
        {
          path: "items.1.prices.0.supplyId",
          message: "Usa el id de un Insumo de la estructura.",
        },
      ],
      [
        {
          path: "items.4.itemId",
          message: "Usá el id de una Partida publicada.",
        },
      ],
      [
        {
          path: "items.3.itemId",
          message:
            "Pídele a Bob la estructura del APU: Finanzas no crea Insumos.",
        },
      ],
    ]);
    expect(
      (await offerOfConversation(conversationId))?.data.economic,
    ).toBeUndefined();
  });
});
