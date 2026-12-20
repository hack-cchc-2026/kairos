import "dotenv/config";
import { execFileSync } from "node:child_process";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { conversations, offers, offerHistory } from "../src/server/schema";
import { Problem } from "../src/server/files";
import {
  listPublishedTenders,
  offerOfConversation,
  offerView,
  openOffer,
  sendOffer,
  writeOffer,
} from "../src/server/offer-thread";
import { writeOfferPart } from "../src/server/offer-store";
import { OFFER_SCHEMA_VERSION } from "../src/offers/schema";
import { DEMO_TENDER_ID, demoTender } from "../src/tenders/demo";
import { publicTender } from "../src/tenders/rules";
import { completeOffer } from "./complete-offer";
import { sentBeforeReviews } from "./historical-offer";

const supplier = async () => {
  const row = {
    id: crypto.randomUUID(),
    name: "Oferente de prueba",
    email: crypto.randomUUID() + "@example.invalid",
    role: "supplier" as const,
  };

  await db.insert(user).values(row);

  return row.id;
};

const status = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return error instanceof Problem ? error.status : error;
  }

  throw new Error("Expected a failure.");
};

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterAll(() => db.$client.end());

describe("the published tenders a supplier finds", () => {
  const ids = async (filter: Parameters<typeof listPublishedTenders>[1]) =>
    (await listPublishedTenders(await supplier(), filter)).map(
      (tender) => tender.id,
    );

  it("summarize the demo tender", async () => {
    const [demo] = (await listPublishedTenders(await supplier(), {})).filter(
      (tender) => tender.id === DEMO_TENDER_ID,
    );

    expect(demo).toEqual({
      id: DEMO_TENDER_ID,
      name: demoTender.general.name,
      buyer: demoTender.general.buyer.name,
      region: "Región Metropolitana",
      available: 480000000,
      closing: demoTender.schedule.closing,
      procedure: "LR",
      offer: null,
    });
  });

  it("filter by the range of the available budget and by region", async () => {
    expect(await ids({ min: 400000000, max: 500000000 })).toContain(
      DEMO_TENDER_ID,
    );
    expect(await ids({ min: 480000001 })).not.toContain(DEMO_TENDER_ID);
    expect(await ids({ max: 479999999 })).not.toContain(DEMO_TENDER_ID);
    expect(await ids({ region: "region metropolitana" })).toContain(
      DEMO_TENDER_ID,
    );
    expect(await ids({ region: "Región de Aysén" })).not.toContain(
      DEMO_TENDER_ID,
    );
  });
});

describe("choosing a tender", () => {
  it("opens one Oferta in its own conversation, owned by the person", async () => {
    const ownerId = await supplier();
    const opened = await openOffer({ tenderId: DEMO_TENDER_ID, ownerId });
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, opened.conversationId));
    const offer = await offerOfConversation(opened.conversationId);

    expect(conversation).toMatchObject({
      userId: ownerId,
      title: demoTender.general.name,
    });
    expect(offer).toMatchObject({
      id: opened.offerId,
      ownerId,
      tenderId: DEMO_TENDER_ID,
      status: "draft",
      data: {},
    });
    expect(await offerView(opened.conversationId)).toMatchObject({
      id: opened.offerId,
      status: "draft",
      tender: { id: DEMO_TENDER_ID, general: demoTender.general },
      issues: expect.arrayContaining([
        { path: "annexes", message: "Falta annexes." },
      ]),
    });
  });

  it("returns the same Oferta when the person chooses the tender again, even at once", async () => {
    const ownerId = await supplier();
    const input = { tenderId: DEMO_TENDER_ID, ownerId };
    const [first, second] = await Promise.all([
      openOffer(input),
      openOffer(input),
    ]);
    const owned = await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, ownerId));

    expect(second).toEqual(first);
    expect(await openOffer(input)).toEqual(first);
    expect(owned).toHaveLength(1);
    expect(
      (await listPublishedTenders(ownerId, {})).find(
        (tender) => tender.id === DEMO_TENDER_ID,
      )?.offer,
    ).toEqual({ conversationId: first.conversationId, status: "draft" });
  });

  it("returns the same Oferta whatever the case of the tender id, even at once", async () => {
    const ownerId = await supplier();
    const [upper, lower] = await Promise.all([
      openOffer({ tenderId: DEMO_TENDER_ID.toUpperCase(), ownerId }),
      openOffer({ tenderId: DEMO_TENDER_ID, ownerId }),
    ]);

    expect(upper).toEqual(lower);
    expect(await offerOfConversation(upper.conversationId)).toMatchObject({
      tenderId: DEMO_TENDER_ID,
    });
  });

  it("gives an Oferta opened before it had a conversation one of its own", async () => {
    const ownerId = await supplier();
    const [legacy] = await db
      .insert(offers)
      .values({
        tenderId: DEMO_TENDER_ID,
        ownerId,
        schemaVersion: OFFER_SCHEMA_VERSION,
        data: { doubts: ["¿Se puede subcontratar?"] },
      })
      .returning();
    const opened = await openOffer({ tenderId: DEMO_TENDER_ID, ownerId });

    expect(opened.offerId).toBe(legacy.id);
    expect(await offerOfConversation(opened.conversationId)).toMatchObject({
      id: legacy.id,
      data: { doubts: ["¿Se puede subcontratar?"] },
    });
    expect(await openOffer({ tenderId: DEMO_TENDER_ID, ownerId })).toEqual(
      opened,
    );
  });

  it("refuses a tender that is not published", async () => {
    expect(
      await status(
        openOffer({ tenderId: crypto.randomUUID(), ownerId: await supplier() }),
      ),
    ).toBe(404);
  });

  it("finds no Oferta in a conversation that has none", async () => {
    const [row] = await db
      .insert(conversations)
      .values({ userId: await supplier() })
      .returning();

    expect(await offerOfConversation(row.id)).toBeNull();
    expect(await offerView(row.id)).toBeNull();
  });

  it("shows an Oferta only in a conversation of the Oferta's owner", async () => {
    const [owner, other] = [await supplier(), await supplier()];
    const [foreign] = await db
      .insert(conversations)
      .values({ userId: other })
      .returning();

    await db.insert(offers).values({
      tenderId: DEMO_TENDER_ID,
      ownerId: owner,
      schemaVersion: OFFER_SCHEMA_VERSION,
      conversationId: foreign.id,
    });

    expect(await offerOfConversation(foreign.id)).toBeNull();
    expect(await offerView(foreign.id)).toBeNull();
  });
});

describe("a write that arrives after its turn ended", () => {
  it("leaves the Oferta as it was", async () => {
    const ownerId = await supplier();
    const opened = await openOffer({ tenderId: DEMO_TENDER_ID, ownerId });
    const ended = new AbortController();

    ended.abort(new Error("El turno venció."));

    await expect(
      writeOfferPart({
        id: opened.offerId,
        ownerId,
        writer: "legal-analyst",
        write: { part: "doubts", value: ["¿Hay visita a terreno?"] },
        signal: ended.signal,
      }),
    ).rejects.toThrow("El turno venció.");
    expect((await offerOfConversation(opened.conversationId))?.data).toEqual(
      {},
    );
  });
});

describe("a save of the person", () => {
  it("is refused when the Oferta changed since the person read it", async () => {
    const ownerId = await supplier();
    const { conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });
    const read = await offerView(conversationId);
    const saved = await writeOffer(conversationId, {
      baseRevision: read!.revision,
      write: { part: "doubts", value: ["¿Hay visita a terreno?"] },
    });

    expect(saved?.data.doubts).toEqual(["¿Hay visita a terreno?"]);
    expect(
      await status(
        writeOffer(conversationId, {
          baseRevision: read!.revision,
          write: { part: "doubts", value: [] },
        }),
      ),
    ).toBe(409);
    expect((await offerView(conversationId))?.data.doubts).toEqual([
      "¿Hay visita a terreno?",
    ]);
  });
});

describe("sending the Oferta", () => {
  it("needs the revision the person read, waits for the reviews, and keeps a sent Oferta frozen", async () => {
    const ownerId = await supplier();
    const { offerId, conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId,
    });
    const stale = (await offerView(conversationId))!.revision;

    for (const write of completeOffer(publicTender(demoTender), 1000))
      await writeOfferPart({ id: offerId, ownerId, writer: "user", write });

    expect(
      await status(sendOffer(conversationId, { baseRevision: stale })),
    ).toBe(409);

    // From the current revision, it waits for the two reviews (ADR 0052).
    const read = (await offerView(conversationId))!;
    expect(
      await status(sendOffer(conversationId, { baseRevision: read.revision })),
    ).toBe(422);

    // An Oferta sent before that decision stays frozen.
    await sentBeforeReviews(offerId);
    const sent = (await offerView(conversationId))!;

    expect(sent.status).toBe("submitted");
    expect(
      await status(
        writeOffer(conversationId, {
          baseRevision: sent.revision,
          write: { part: "doubts", value: ["¿Hay visita a terreno?"] },
        }),
      ),
    ).toBe(409);
    expect(
      await status(sendOffer(conversationId, { baseRevision: sent.revision })),
    ).toBe(409);
    expect((await offerView(conversationId))?.data.doubts).toBeUndefined();
  });
});

describe("the Historial of the Oferta", () => {
  it("lists only the owner's part writes up to the revision it reads, with no snapshot, account, Turno or send", async () => {
    const [ownerId, otherId] = [await supplier(), await supplier()];
    const mine = await openOffer({ tenderId: DEMO_TENDER_ID, ownerId });
    const theirs = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId: otherId,
    });
    const doubts = (value: string) => ({
      part: "doubts" as const,
      value: [value],
    });

    await writeOfferPart({
      id: mine.offerId,
      ownerId,
      writer: "legal-analyst",
      write: doubts("¿Hay visita a terreno?"),
    });
    await writeOffer(mine.conversationId, {
      baseRevision: 1,
      write: doubts("¿Se puede subcontratar?"),
    });
    await writeOfferPart({
      id: theirs.offerId,
      ownerId: otherId,
      writer: "user",
      write: doubts("DUDA AJENA"),
    });

    // A send, a write under another account and one past the revision read.
    const stored = {
      offerId: mine.offerId,
      schemaVersion: OFFER_SCHEMA_VERSION,
      data: {},
      writer: "user" as const,
    };
    await db.insert(offerHistory).values([
      {
        ...stored,
        revision: 3,
        accountId: ownerId,
        status: "submitted",
        part: "submit",
        acknowledgedIds: [],
      },
      {
        ...stored,
        revision: 4,
        accountId: otherId,
        status: "draft",
        part: "doubts",
      },
      {
        ...stored,
        revision: 5,
        accountId: ownerId,
        status: "draft",
        part: "doubts",
      },
    ]);
    await db
      .update(offers)
      .set({ revision: 4 })
      .where(inArray(offers.id, [mine.offerId, theirs.offerId]));

    const dates = (
      await db
        .select({ at: offerHistory.createdAt })
        .from(offerHistory)
        .where(eq(offerHistory.offerId, mine.offerId))
        .orderBy(offerHistory.revision)
    ).map(({ at }) => at.toISOString());

    expect((await offerView(mine.conversationId))?.history).toEqual([
      { revision: 1, part: "doubts", author: "assistant", at: dates[0] },
      { revision: 2, part: "doubts", author: "user", at: dates[1] },
    ]);
    expect((await offerView(theirs.conversationId))?.history).toEqual([
      { revision: 1, part: "doubts", author: "user", at: expect.any(String) },
    ]);
  });
});

it("serializes writes and keeps each committed snapshot immutable", async () => {
  const ownerId = await supplier();
  const { conversationId, offerId } = await openOffer({
    ownerId,
    tenderId: DEMO_TENDER_ID,
  });
  expect((await offerView(conversationId))?.revision).toBe(0);
  await Promise.all(
    ["one", "two"].map((reason) =>
      writeOfferPart({
        ownerId,
        id: offerId,
        writer: "legal-analyst",
        write: { part: "doubts", value: [reason] },
      }),
    ),
  );
  const history = await db
    .select()
    .from(offerHistory)
    .where(eq(offerHistory.offerId, offerId))
    .orderBy(offerHistory.revision);
  expect(history.map((h) => h.revision)).toEqual([1, 2]);
  expect(history[0]).toMatchObject({
    part: "doubts",
    writer: "legal-analyst",
    accountId: ownerId,
    status: "draft",
  });
  expect(history[0].data).not.toEqual(history[1].data);
  expect(await offerView(conversationId)).toMatchObject({
    revision: 2,
    data: history[1].data,
  });
  await expect(
    db.delete(offerHistory).where(eq(offerHistory.offerId, offerId)),
  ).rejects.toThrow();
  await expect(
    db
      .update(offerHistory)
      .set({ revision: 3 })
      .where(eq(offerHistory.offerId, offerId)),
  ).rejects.toThrow();
});

it("shares the authorized plan across readOffer, chat and the workspace without writes", async () => {
  const ownerId = await supplier();
  const { conversationId } = await openOffer({
    ownerId,
    tenderId: DEMO_TENDER_ID,
  });
  const { profiles } = await import("../src/profile");
  const { readOffer } = await import("../src/profile/bob/tools");
  const { noPaidCalls } = await import("../src/profile/schemas");
  const { workspaceOf } = await import("../src/workspace/workspace");
  const { readThread } = await import("../src/server/store");
  const signal = AbortSignal.timeout(10000);
  const ask = (text: string, user = ownerId) =>
    profiles.bob.command?.(
      {
        ownerId: user,
        conversationId,
        text,
        files: [],
        history: [],
        artifact: null,
      },
      signal,
      () => {},
    );
  const read = (user: string) =>
    readOffer.run(
      {},
      {
        conversation: { id: conversationId, ownerId: user },
        signal,
        files: [],
        paid: noPaidCalls,
        caller: { agent: "bob", subagent: null },
      },
    );
  const before = await offerView(conversationId);
  const stages = workspaceOf({
    agent: "Bob",
    thread: await readThread(conversationId),
    offer: before,
    technical: null,
    title: "Oferta",
  }).stages;
  expect(await read(ownerId)).toMatchObject({
    plan: stages.map(({ name, status }) => ({ name, status })),
  });
  const answer = await ask("¿Cómo va la oferta?");
  expect(answer?.text).toContain("0 de 8");
  expect(answer?.text).toContain("Paso actual · Analizar la oportunidad");
  expect(answer?.text).not.toContain("|");
  expect(answer?.text).toContain("Por hacer · Preparar el envío");
  expect(answer?.text).toContain("Por hacer · Revisión de la empresa");
  expect((await ask("¿Cómo vamos?"))?.text).toBe(answer?.text);
  expect(await ask("¿Cómo vamos? Prepara la oferta.")).toBeUndefined();
  const stranger = await supplier();
  expect(await read(stranger)).toMatchObject({ offer: null });
  expect((await ask("Plan de trabajo", stranger))?.text).not.toContain(
    "0 de 8",
  );
  expect(await offerView(conversationId)).toEqual(before);
});
