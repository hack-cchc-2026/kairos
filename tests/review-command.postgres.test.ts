import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, tenders } from "../src/server/schema";
import { reviewRequest } from "../src/profile/kai/review-request";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";

// K17: each request runs a new review on the current draft, even when nothing
// changed, and the stored Hallazgos are replaced, never duplicated.
const account = () => ({
  id: crypto.randomUUID(),
  name: "Comprador",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
});
const owner = account();
const stranger = account();
const [economic, experience, technical] = demoTender.criteria.items;
const short = {
  ...demoTender,
  criteria: {
    ...demoTender.criteria,
    items: [
      economic,
      experience,
      { ...technical, weight: technical.weight - 5 },
    ],
  },
};

beforeAll(() => db.insert(user).values([owner, stranger]));
afterAll(() => db.$client.end());

const turn = (conversationId: string, ownerId: string, text: string) =>
  reviewRequest(
    { conversationId, ownerId, text, history: [], files: [], artifact: null },
    AbortSignal.timeout(10000),
    () => {},
  );

it("reviews again on every request and keeps one Hallazgo per finding", async () => {
  const [chat] = await db
    .insert(conversations)
    .values({ userId: owner.id })
    .returning({ id: conversations.id });
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId: owner.id,
      conversationId: chat.id,
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: short,
    })
    .returning({ id: tenders.id });
  const findings = async () =>
    (await db.select().from(tenders).where(eq(tenders.id, row.id)))[0].data
      .findings ?? [];

  expect(await turn(chat.id, owner.id, "Hola")).toBeUndefined();
  const first = await turn(chat.id, owner.id, "Vuelve a revisar la licitación");
  expect(first?.text).toMatch(/^Revisé la Licitación de nuevo/);
  expect(first?.text).toContain("suman 95%");
  const once = await findings();
  expect(once.filter((f) => f.id.startsWith("criteria-total"))).toHaveLength(1);

  const second = await turn(
    chat.id,
    owner.id,
    "Vuelve a revisar la licitación",
  );
  expect(second?.text).toMatch(/^Revisé la Licitación de nuevo/);
  expect(await findings()).toEqual(once);

  await db
    .update(tenders)
    .set({ data: { ...demoTender, findings: once } })
    .where(eq(tenders.id, row.id));
  await turn(chat.id, owner.id, "Revisa la licitación de nuevo");
  expect(
    (await findings()).filter((f) => f.id.startsWith("criteria-total")),
  ).toEqual([]);

  const foreign = await turn(
    chat.id,
    stranger.id,
    "Vuelve a revisar la licitación",
  );
  expect(foreign?.text).toBe("Necesitas una Licitación en borrador.");
});
