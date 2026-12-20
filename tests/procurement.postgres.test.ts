import { confirmDemoBudget } from "./confirm-budget";
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { Client, DatabaseError } from "pg";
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
import { offers, tenders } from "../src/server/schema";
import { Problem } from "../src/server/files";
import { pinSearchPath } from "../src/server/search-path";
import {
  createTender,
  publishTender,
  readPublishedTender,
  writeTenderPart,
} from "../src/server/tender-store";
import {
  createOffer,
  submitOffer,
  writeOfferPart,
} from "../src/server/offer-store";
import type { Writer } from "../src/shared/writers";
import { correctPrice, costingOf } from "../src/tenders/costing";
import { chileanHolidays } from "../src/tenders/holidays";
import { calendarSchedule, classifyProcedure } from "../src/tenders/planning";
import { publicTender, Rejected } from "../src/tenders/rules";
import {
  DEMO_BUYER,
  DEMO_PUBLISHED_AT,
  DEMO_TENDER_ID,
  demoTender,
} from "../src/tenders/demo";
import { tenderWrite } from "../src/tenders/schema";
import { priced, structures } from "./complete-offer";
import { sentBeforeReviews } from "./historical-offer";

const seed = () =>
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);

const failure = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return error;
  }

  throw new Error("Expected a failure.");
};

const status = async (run: Promise<unknown>) => {
  const error = await failure(run);

  return error instanceof Problem ? error.status : error;
};

// Drizzle wraps the driver error; the trigger's code and message live in its cause.
const triggerRefusal = async (run: Promise<unknown>) => {
  const error = await failure(run);
  const cause = error instanceof Error ? error.cause : undefined;

  return cause instanceof DatabaseError ? [cause.code, cause.message] : error;
};

const closed = ["23000", expect.stringContaining("no se puede modificar")];

const buyer = {
  id: crypto.randomUUID(),
  name: "Comprador de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
};
const bidder = {
  id: crypto.randomUUID(),
  name: "Oferente de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "supplier" as const,
};

beforeAll(async () => {
  seed();
  seed();
  await db.insert(user).values([buyer, bidder]);
});

afterAll(() => db.$client.end());

afterEach(() => {
  vi.useRealTimers();
});

const publishingAt = (instant: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instant));
};

const serviceItems = (quantity: number) => [
  { id: "p1", description: "Servicio completo", unit: "gl", quantity },
];

const servicePricedAt = (amount: number) => ({
  p1: {
    supplies: [
      {
        kind: "labor" as const,
        description: "Servicio",
        unit: "gl",
        yield: 1,
        price: {
          amount,
          source: { kind: "user" as const, correctedOn: "2026-12-19" },
        },
      },
    ],
    overheadPct: 0,
    profitPct: 0,
  },
});

describe("the seeded demo tender", () => {
  it("exists once, published, with only its public parts readable", async () => {
    const rows = await db
      .select()
      .from(tenders)
      .where(eq(tenders.id, DEMO_TENDER_ID));
    const owners = await db
      .select()
      .from(user)
      .where(eq(user.id, DEMO_BUYER.id));
    const read = await readPublishedTender(DEMO_TENDER_ID);

    expect(rows.map((row) => row.status)).toEqual(["published"]);
    expect(owners).toHaveLength(1);
    expect(read.publishedAt).toBeInstanceOf(Date);
    expect(read.tender.items).toHaveLength(4);
    expect(Object.keys(read.tender)).not.toContain("costing");
  });

  it("answers 404 for an id that is not a published tender", async () => {
    expect(await status(readPublishedTender("no-es-un-uuid"))).toBe(404);
    expect(await status(readPublishedTender(crypto.randomUUID()))).toBe(404);
  });

  it("cannot be edited through the store or behind it", async () => {
    const write = tenderWrite.parse({
      part: "budget",
      value: { available: 1 },
    });

    expect(
      await status(
        writeTenderPart({
          id: DEMO_TENDER_ID,
          ownerId: DEMO_BUYER.id,
          writer: "user",
          write,
        }),
      ),
    ).toBe(409);

    expect(
      await triggerRefusal(
        db
          .update(tenders)
          .set({ data: {} })
          .where(eq(tenders.id, DEMO_TENDER_ID)),
      ),
    ).toEqual(closed);
    expect(
      await triggerRefusal(
        db.delete(tenders).where(eq(tenders.id, DEMO_TENDER_ID)),
      ),
    ).toEqual(closed);
  });
});

describe("a tender and an offer through the stores", () => {
  let tenderId = "";

  it("publishes a tender only when it is complete", async () => {
    const created = await createTender(buyer.id);

    tenderId = created.id;

    for (const [part, value] of Object.entries(demoTender))
      await writeTenderPart({
        id: tenderId,
        ownerId: buyer.id,
        writer: "user",
        write: tenderWrite.parse({ part, value }),
      });

    expect(
      await status(
        writeTenderPart({
          id: tenderId,
          ownerId: bidder.id,
          writer: "user",
          write: tenderWrite.parse({ part: "budget", value: { available: 1 } }),
        }),
      ),
    ).toBe(404);
    expect(await status(createOffer({ tenderId, ownerId: bidder.id }))).toBe(
      404,
    );
    expect(
      await status(
        publishTender({
          id: tenderId,
          ownerId: buyer.id,
          actor: "history-analyst",
        }),
      ),
    ).toBe(403);

    await writeTenderPart({
      id: tenderId,
      ownerId: buyer.id,
      writer: "user",
      write: {
        part: "budget",
        value: {
          available: {
            pending: { role: "finance", reason: "Sin certificado." },
          },
        },
      },
    });

    publishingAt(DEMO_PUBLISHED_AT);

    const refused = await failure(
      publishTender({ id: tenderId, ownerId: buyer.id, actor: "kai" }),
    );

    expect(refused instanceof Rejected && refused.status).toBe(422);
    expect(
      refused instanceof Rejected && refused.issues.map((issue) => issue.path),
    ).toEqual(["budget.available"]);

    await writeTenderPart({
      id: tenderId,
      ownerId: buyer.id,
      writer: "user",
      write: { part: "budget", value: demoTender.budget },
    });

    await confirmDemoBudget({ id: tenderId, ownerId: buyer.id });
    const published = await publishTender({
      id: tenderId,
      ownerId: buyer.id,
      actor: "kai",
    });

    expect(published.status).toBe("published");
    expect(published.publishedAt).toEqual(new Date(DEMO_PUBLISHED_AT));
  });

  it("keeps one offer per bidder, bound to the format, frozen once submitted", async () => {
    const offer = await createOffer({ tenderId, ownerId: bidder.id });
    const owned = { id: offer.id, ownerId: bidder.id };

    expect(await status(createOffer({ tenderId, ownerId: bidder.id }))).toBe(
      409,
    );

    const renamed = await failure(
      writeOfferPart({
        ...owned,
        writer: "legal-analyst",
        write: {
          part: "annexes",
          value: { "anexo-1": { "nombre-legal": "X" } },
        },
      }),
    );

    expect(
      renamed instanceof Rejected && renamed.issues.map((issue) => issue.path),
    ).toEqual(["annexes.anexo-1.nombre-legal"]);
    expect(
      await status(submitOffer({ ...owned, baseRevision: 0, actor: "user" })),
    ).toBe(422);

    await writeOfferPart({
      ...owned,
      writer: "legal-analyst",
      write: {
        part: "annexes",
        value: {
          "anexo-1": {
            "razon-social": "Constructora Ejemplo SpA",
            rut: "76.000.000-0",
            representante: "Persona de ejemplo",
          },
          "anexo-2": {
            obras: [
              {
                mandante: "Municipalidad de ejemplo",
                obra: "Limpieza de cauces",
                termino: "2025-11-30",
              },
            ],
            maquinaria: [
              { equipo: "Retroexcavadora", cantidad: 1, propia: true },
            ],
          },
          "anexo-3": {
            "plazo-dias": 240,
            "acepta-bases": true,
          },
        },
      },
    });
    await writeOfferPart({
      ...owned,
      writer: "technical-analyst",
      write: {
        part: "technical",
        value: { metodologia: "Plan.", seguridad: "Prevención." },
      },
    });
    await writeOfferPart({
      ...owned,
      writer: "technical-analyst",
      write: { part: "apu", value: structures(publicTender(demoTender)) },
    });
    await writeOfferPart({
      ...owned,
      writer: "financial-analyst",
      write: {
        part: "economic",
        value: {
          p1: priced(1),
          p2: priced(1),
          p3: priced(1),
          p4: priced(1),
        },
      },
    });

    // Only the person sends: Bob has no say once the Oferta is ready.
    expect(
      await status(submitOffer({ ...owned, baseRevision: 4, actor: "bob" })),
    ).toBe(403);
    // Not even the person sends without the two reviews (ADR 0052).
    const refused = await submitOffer({
      ...owned,
      baseRevision: 4,
      actor: "user",
    }).catch((error: unknown) => error);
    expect(
      refused instanceof Rejected && refused.issues.map((issue) => issue.path),
    ).toEqual(["buyerReview", "bidderReview"]);
    const submitted = await sentBeforeReviews(owned.id);

    expect(submitted.submittedAt).toBeInstanceOf(Date);
    expect(
      await status(
        writeOfferPart({
          ...owned,
          writer: "legal-analyst",
          write: { part: "doubts", value: ["¿Plazo?"] },
        }),
      ),
    ).toBe(409);
    expect(
      await triggerRefusal(
        db.update(offers).set({ data: {} }).where(eq(offers.id, offer.id)),
      ),
    ).toEqual(closed);
  });
});

describe("a price correction after the Tramo was set", () => {
  const publication = "2026-12-21T12:00:00-03:00";
  const items = [
    { id: "p1", description: "Servicio completo", unit: "gl", quantity: 1 },
  ];
  const costing = costingOf(items, {
    p1: {
      supplies: [
        {
          kind: "labor",
          description: "Servicio",
          unit: "gl",
          yield: 1,
          price: {
            amount: 218406000,
            source: { kind: "user", correctedOn: "2026-12-19" },
          },
        },
      ],
      overheadPct: 0,
      profitPct: 0,
    },
  });
  const corrected = correctPrice(items, costing, {
    itemId: "p1",
    supply: 0,
    amount: 436812000,
    correctedOn: "2026-12-19",
  });
  const plan = (referenceBudget: number) => {
    const classification = classifyProcedure({
      referenceBudget,
      publication: new Date(publication),
      greatComplexity: false,
    });

    return {
      procedure: classification.procedure,
      schedule: {
        ...calendarSchedule(publication, classification, chileanHolidays),
        award: "2027-03-01T15:00:00-03:00",
      },
    };
  };

  it("holds publication until the Tramo and the Cronograma follow the corrected Presupuesto referencial", async () => {
    const { id } = await createTender(buyer.id);
    const owned = { id, ownerId: buyer.id };
    const write = (writer: Writer, part: string, value: unknown) =>
      writeTenderPart({
        ...owned,
        writer,
        write: tenderWrite.parse({ part, value }),
      });
    const lp = plan(218406000);

    publishingAt(publication);

    for (const [part, value] of Object.entries({ ...demoTender, items }))
      if (!["costing", "procedure", "schedule"].includes(part))
        await write("user", part, value);

    expect(costing.referenceBudget).toBe(218406000);
    expect(lp.procedure).toMatchObject({
      utm: 3000,
      type: "LP",
      mandatoryAnalysis: false,
    });

    await write("budget-estimator", "costing", costing);
    await write("budget-estimator", "procedure", lp.procedure);
    await write("budget-estimator", "schedule", lp.schedule);

    expect(corrected?.referenceBudget).toBe(436812000);

    await write("budget-estimator", "costing", corrected);

    await confirmDemoBudget(owned);
    const refused = await failure(publishTender({ ...owned, actor: "kai" }));

    expect(refused instanceof Rejected && refused.status).toBe(422);
    expect(
      refused instanceof Rejected && refused.issues.map((issue) => issue.path),
    ).toEqual(["procedure"]);

    const lr = plan(436812000);

    expect(lr.procedure).toMatchObject({
      utm: 6000,
      type: "LR",
      mandatoryAnalysis: true,
    });

    await write("budget-estimator", "procedure", lr.procedure);

    const shortTerm = await failure(publishTender({ ...owned, actor: "kai" }));

    expect(
      shortTerm instanceof Rejected &&
        shortTerm.issues.map((issue) => issue.path),
    ).toEqual(["schedule.closing"]);

    await write("budget-estimator", "schedule", lr.schedule);

    expect((await publishTender({ ...owned, actor: "kai" })).status).toBe(
      "published",
    );
    expect((await readPublishedTender(id)).tender.procedure).toEqual({
      type: "LR",
      article: "Reglamento de la Ley N° 19.886, art. 46",
      awardLines: 1,
      mandatoryAnalysis: true,
    });
  });
});

describe("a quantity changed after the costing was set", () => {
  const publication = "2026-12-19T12:00:00-03:00";
  const estimate = (quantity: number) => {
    const costing = costingOf(
      serviceItems(quantity),
      servicePricedAt(182005001),
    );
    const classification = classifyProcedure({
      referenceBudget: costing.referenceBudget,
      publication: new Date(publication),
      greatComplexity: false,
    });

    return {
      costing,
      procedure: classification.procedure,
      schedule: {
        ...calendarSchedule(publication, classification, chileanHolidays),
        award: "2027-03-01T15:00:00-03:00",
      },
    };
  };

  it("holds publication until the costing, the Tramo and the Cronograma follow the new quantity", async () => {
    const { id } = await createTender(buyer.id);
    const owned = { id, ownerId: buyer.id };
    const write = (writer: Writer, part: string, value: unknown) =>
      writeTenderPart({
        ...owned,
        writer,
        write: tenderWrite.parse({ part, value }),
      });
    const writeEstimate = async (estimated: ReturnType<typeof estimate>) => {
      for (const [part, value] of Object.entries(estimated))
        await write("budget-estimator", part, value);
    };
    const one = estimate(1);

    publishingAt(publication);

    for (const [part, value] of Object.entries({
      ...demoTender,
      items: serviceItems(1),
    }))
      if (!["costing", "procedure", "schedule"].includes(part))
        await write("user", part, value);

    expect(one.costing.referenceBudget).toBe(182005001);
    expect(one.procedure).toMatchObject({
      type: "LP",
      mandatoryAnalysis: false,
    });

    await writeEstimate(one);
    await write("user", "items", serviceItems(2));

    await confirmDemoBudget(owned);
    const refused = await failure(publishTender({ ...owned, actor: "kai" }));

    expect(refused instanceof Rejected && refused.status).toBe(422);
    expect(refused instanceof Rejected && refused.issues).toEqual([
      {
        path: "costing.referenceBudget",
        message:
          "El Presupuesto referencial no corresponde a las Partidas y sus APU, que suman CLP 364.010.002. Recalcula el costeo, el Tramo y el Cronograma.",
      },
    ]);

    const two = estimate(2);

    expect(two.costing.referenceBudget).toBe(364010002);
    expect(two.procedure).toMatchObject({
      type: "LR",
      mandatoryAnalysis: true,
    });

    await writeEstimate(two);

    expect((await publishTender({ ...owned, actor: "kai" })).status).toBe(
      "published",
    );
    expect((await readPublishedTender(id)).tender.procedure).toEqual({
      type: "LR",
      article: "Reglamento de la Ley N° 19.886, art. 46",
      awardLines: 1,
      mandatoryAnalysis: true,
    });
  });
});

describe("an article the norm table does not give", () => {
  const invented = "DS 661, art. 999";
  const inventedIssue = {
    path: "procedure.article",
    message:
      "El artículo de un LR es el que da la tabla de normas: Reglamento de la Ley N° 19.886, art. 46.",
  };

  it("refuses to write it or publish it until the procedure cites the norm table", async () => {
    const { id } = await createTender(buyer.id);
    const owned = { id, ownerId: buyer.id };
    const write = (writer: Writer, part: string, value: unknown) =>
      writeTenderPart({
        ...owned,
        writer,
        write: tenderWrite.parse({ part, value }),
      });

    publishingAt(DEMO_PUBLISHED_AT);

    for (const [part, value] of Object.entries(demoTender))
      if (part !== "procedure") await write("user", part, value);

    const { procedure } = classifyProcedure({
      referenceBudget: demoTender.costing.referenceBudget,
      publication: new Date(DEMO_PUBLISHED_AT),
      greatComplexity: false,
    });
    const refusedWrite = await failure(
      writeTenderPart({
        ...owned,
        writer: "budget-estimator",
        write: {
          part: "procedure",
          value: { ...procedure, article: invented },
        },
      }),
    );

    expect(refusedWrite instanceof Rejected && refusedWrite.status).toBe(422);
    expect(refusedWrite instanceof Rejected && refusedWrite.issues).toEqual([
      inventedIssue,
    ]);

    const [stored] = await db.select().from(tenders).where(eq(tenders.id, id));

    await db
      .update(tenders)
      .set({
        data: {
          ...stored.data,
          procedure: { ...procedure, article: invented },
        },
      })
      .where(eq(tenders.id, id));

    await confirmDemoBudget(owned);
    const refused = await failure(publishTender({ ...owned, actor: "kai" }));

    expect(refused instanceof Rejected && refused.issues).toEqual([
      inventedIssue,
    ]);

    await write("budget-estimator", "procedure", procedure);

    expect((await publishTender({ ...owned, actor: "kai" })).status).toBe(
      "published",
    );
    expect((await readPublishedTender(id)).tender.procedure.article).toBe(
      "Reglamento de la Ley N° 19.886, art. 46",
    );
  });
});

describe("a publication later than the Cronograma planned", () => {
  const planned = "2026-12-01T12:00:00-03:00";
  const schedule = {
    publication: planned,
    questionsStart: planned,
    questionsEnd: "2026-12-11T15:00:00-03:00",
    answersPublication: "2026-12-21T15:00:00-03:00",
    closing: "2026-12-31T15:00:00-03:00",
    opening: "2026-12-31T16:00:00-03:00",
    award: "2027-02-19T15:00:00-03:00",
  };

  it("counts the minimum term from the instant it publishes and records that instant", async () => {
    const { id } = await createTender(buyer.id);
    const owned = { id, ownerId: buyer.id };

    for (const [part, value] of Object.entries({ ...demoTender, schedule }))
      await writeTenderPart({
        ...owned,
        writer: "user",
        write: tenderWrite.parse({ part, value }),
      });

    publishingAt("2026-12-19T12:00:00-03:00");

    await confirmDemoBudget(owned);
    const late = await failure(publishTender({ ...owned, actor: "kai" }));

    expect(late instanceof Rejected && late.issues).toEqual([
      {
        path: "schedule.closing",
        message:
          "El cierre queda a 12 días de la publicación y un LR exige al menos 30 (Reglamento de la Ley N° 19.886, art. 46). Recalcula el Cronograma.",
      },
    ]);

    publishingAt(planned);

    expect(
      (await publishTender({ ...owned, actor: "kai" })).publishedAt,
    ).toEqual(new Date(planned));
  });
});

describe("a Tramo classified at a UTM other than SII's for the month", () => {
  it("holds publication until the Tramo is classified at SII's UTM for the month it publishes in", async () => {
    const { id } = await createTender(buyer.id);
    const owned = { id, ownerId: buyer.id };
    const referenceBudget = 364010001;
    const write = (part: string, value: unknown) =>
      writeTenderPart({
        ...owned,
        writer: "user",
        write: tenderWrite.parse({ part, value }),
      });

    const items = serviceItems(1);

    for (const [part, value] of Object.entries({
      ...demoTender,
      items,
      costing: costingOf(items, servicePricedAt(referenceBudget)),
      procedure: {
        utm: referenceBudget / 73000,
        utmValue: 73000,
        type: "LP",
        article: "Reglamento de la Ley N° 19.886, art. 46",
        awardLines: 1,
        mandatoryAnalysis: false,
      },
    }))
      await write(part, value);

    publishingAt("2026-12-19T12:00:00-03:00");

    await confirmDemoBudget(owned);
    const refused = await failure(publishTender({ ...owned, actor: "kai" }));

    expect(refused instanceof Rejected && refused.issues).toEqual([
      {
        path: "procedure.utmValue",
        message:
          "El Tramo no usa la UTM de diciembre de 2026, que el SII fija en CLP 72.802. Recalcula el Tramo y el Cronograma.",
      },
    ]);

    const { procedure } = classifyProcedure({
      referenceBudget,
      publication: new Date(),
      greatComplexity: false,
    });

    expect(procedure).toMatchObject({
      utmValue: 72802,
      type: "LR",
      mandatoryAnalysis: true,
    });

    await write("procedure", procedure);

    expect((await publishTender({ ...owned, actor: "kai" })).status).toBe(
      "published",
    );
  });
});

describe("offers against the seeded tender", () => {
  const supplier = () => ({
    id: crypto.randomUUID(),
    name: "Oferente de prueba",
    email: crypto.randomUUID() + "@example.invalid",
    role: "supplier" as const,
  });

  it("creates a draft even when the caller passes a closed status", async () => {
    const owner = supplier();
    const input = {
      tenderId: DEMO_TENDER_ID,
      ownerId: owner.id,
      status: "submitted" as const,
      submittedAt: new Date(),
    };

    await db.insert(user).values(owner);

    const offer = await createOffer(input);

    expect([offer.status, offer.submittedAt]).toEqual(["draft", null]);
  });

  it("finishes more concurrent writes than the pool has connections", async () => {
    const owner = supplier();

    await db.insert(user).values(owner);

    const offer = await createOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId: owner.id,
    });
    const writes = Array.from({ length: 12 }, (_, index) =>
      writeOfferPart({
        id: offer.id,
        ownerId: owner.id,
        writer: "legal-analyst",
        write: { part: "doubts", value: ["Duda " + index] },
      }),
    );

    expect(await Promise.all(writes)).toHaveLength(12);
  }, 10000);
});

describe("the agent schemas", () => {
  // The test role is bob, named like the agent schema 0003 creates.
  it("leave an unqualified migration table in public", async () => {
    const client = new Client({
      connectionString: pinSearchPath(process.env.DATABASE_URL!),
    });

    await client.connect();

    try {
      await client.query("create table search_path_probe (id int)");

      const { rows } = await client.query<{ schema: string }>(
        "select schemaname as schema from pg_tables where tablename = 'search_path_probe'",
      );

      await client.query("drop table search_path_probe");
      expect(rows).toEqual([{ schema: "public" }]);
    } finally {
      await client.end();
    }
  });

  it("pin the app connection to public", async () => {
    const { rows } = await db.$client.query<{ search_path: string }>(
      "show search_path",
    );

    expect(rows[0].search_path).toBe("public");
  });
});
