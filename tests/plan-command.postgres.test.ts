import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, tenders } from "../src/server/schema";
import { planCommand } from "../src/profile/kai/estimate";
import { costingOf } from "../src/tenders/costing";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";

// OT 04 / K10 in the database: the buyer's chat order stores the Tramo and the
// Cronograma under the budget-estimator, for that buyer's draft only.
const account = () => ({
  id: crypto.randomUUID(),
  name: "Comprador",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
});
const owner = account();
const stranger = account();

async function draft(ownerId: string) {
  const [chat] = await db
    .insert(conversations)
    .values({ userId: ownerId })
    .returning({ id: conversations.id });
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId,
      conversationId: chat.id,
      schemaVersion: TENDER_SCHEMA_VERSION,
      need: { previousTender: "2345-96-LR26", changes: [] },
      data: {
        ...demoTender,
        costing: costingOf(
          demoTender.items ?? [],
          demoTender.costing?.apu ?? {},
        ),
        procedure: undefined,
        schedule: undefined,
      },
    })
    .returning({ id: tenders.id });
  return { conversationId: chat.id, tenderId: row.id };
}

const turn = (conversationId: string, ownerId: string, text: string) =>
  planCommand(
    { conversationId, ownerId, text, history: [], files: [], artifact: null },
    AbortSignal.timeout(10000),
    () => {},
  );

const stored = async (id: string) =>
  (await db.select().from(tenders).where(eq(tenders.id, id)))[0].data;

beforeAll(() => db.insert(user).values([owner, stranger]));
afterAll(() => db.$client.end());

describe("asking KAI for the Tramo and the Cronograma", () => {
  it("stores both from the costed Partidas and reports them in Chile time", async () => {
    const { conversationId, tenderId } = await draft(owner.id);

    const reply = await turn(
      conversationId,
      owner.id,
      "Calcula el tramo y el cronograma para publicar el 21-12-2026, sin gran complejidad.",
    );

    expect(reply?.text).toMatch(/^Tramo LR: /);
    expect(reply?.text).toContain("Cierre: 21-01-2027");
    const data = await stored(tenderId);
    expect(data.procedure).toMatchObject({
      type: "LR",
      mandatoryAnalysis: true,
    });
    expect(data.schedule).toMatchObject({
      publication: "2026-12-21T12:00:00-03:00",
      closing: "2027-01-21T15:00:00-03:00",
    });
  });

  it("records the award date the person states after the opening", async () => {
    const { conversationId, tenderId } = await draft(owner.id);

    const reply = await turn(
      conversationId,
      owner.id,
      "Calcula el tramo y el cronograma para publicar el 21-12-2026, sin gran complejidad, y adjudicar el 15-03-2027.",
    );

    expect(reply?.text).toContain("Adjudicación: 15-03-2027");
    expect((await stored(tenderId)).schedule?.award).toBe(
      "2027-03-15T15:00:00-03:00",
    );
  });

  it("asks for the day before writing anything", async () => {
    const { conversationId, tenderId } = await draft(owner.id);

    const reply = await turn(
      conversationId,
      owner.id,
      "Calcula el tramo y el cronograma",
    );

    expect(reply?.text).toMatch(/^Indica el día previsto de publicación/);
    expect((await stored(tenderId)).procedure).toBeUndefined();
  });

  it("writes nothing on another buyer's draft", async () => {
    const { conversationId, tenderId } = await draft(owner.id);

    await turn(
      conversationId,
      stranger.id,
      "Calcula el tramo y el cronograma para publicar el 21-12-2026.",
    );

    expect((await stored(tenderId)).procedure).toBeUndefined();
  });

  it("leaves other messages to the rest of the turn", async () => {
    const { conversationId } = await draft(owner.id);

    expect(
      await turn(conversationId, owner.id, "Revisa los precios"),
    ).toBeUndefined();
  });
});
