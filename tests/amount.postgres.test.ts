import { eq } from "drizzle-orm";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import {
  conversations,
  tenders,
  amountConfirmations,
} from "../src/server/schema";
import {
  editReview,
  confirmAmount,
  changeAmount,
  publishTender,
  readFicha,
  writeConversationTender,
  registerConversationNeed,
} from "../src/server/tender-store";
import { demoTender, DEMO_PUBLISHED_AT } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { profiles } from "../src/profile";

afterAll(() => db.$client.end());
afterEach(() => vi.useRealTimers());
async function draft() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(DEMO_PUBLISHED_AT));
  const userId = crypto.randomUUID();
  await db.insert(user).values({
    id: userId,
    email: userId + "@example.invalid",
    name: "Comprador",
    role: "buyer",
  });
  const [chat] = await db.insert(conversations).values({ userId }).returning();
  const amount = 125000000;
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId: userId,
      conversationId: chat.id,
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: {
        ...demoTender,
        budget: { available: amount },
        bases: undefined,
        annexes: undefined,
      },
    })
    .returning();
  const conversation = { ownerId: userId, id: chat.id };
  await writeConversationTender(conversation, "bases-writer", [
    { part: "bases", value: demoTender.bases },
    { part: "annexes", value: demoTender.annexes },
  ]);
  const viewer = { agent: "kai" as const, userId };
  const input = {
    amount,
    version: row.amountVersion,
    confirmed: true as const,
  };
  const owned = { id: row.id, ownerId: userId };
  return {
    viewer,
    input,
    owned,
    conversation,
    read: () => readFicha(chat.id),
    publish: () => publishTender({ ...owned, actor: "kai" }),
  };
}
it("K5 finishes Bases and Anexos without consent, records the session and never publishes by confirming", async () => {
  const { viewer, input, owned, read, publish } = await draft();
  expect((await read())?.amountReview).toMatchObject({
    amount: 125000000,
    confirmed: false,
    blockers: [],
  });
  await expect(publish()).rejects.toMatchObject({
    status: 422,
    issues: [{ path: "budget.available" }],
  });
  expect(profiles.kai.tools.map((tool) => tool.name)).not.toContain(
    "confirmAmount",
  );
  await expect(
    confirmAmount({ ...viewer, agent: "bob" }, owned.id, input),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    confirmAmount({ ...viewer, userId: crypto.randomUUID() }, owned.id, input),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    confirmAmount(viewer, owned.id, { ...input, amount: 130000000 }),
  ).rejects.toMatchObject({ status: 409 });
  await confirmAmount(viewer, owned.id, input);
  expect(await read()).toMatchObject({
    status: "draft",
    amountReview: { confirmed: true },
  });
  const [receipt] = await db
    .select()
    .from(amountConfirmations)
    .where(eq(amountConfirmations.tenderId, owned.id));
  expect(receipt).toMatchObject({
    confirmedBy: viewer.userId,
    amount: 125000000,
    createdAt: expect.any(Date),
  });
  await changeAmount(viewer, owned.id, {
    version: input.version,
    amount: 130000000,
  });
  const updated = await read();
  expect(updated).toMatchObject({
    status: "draft",
    amountReview: { amount: 130000000, confirmed: false },
  });
  await expect(publish()).rejects.toMatchObject({ status: 422 });
  await expect(confirmAmount(viewer, owned.id, input)).rejects.toMatchObject({
    status: 409,
  });
  if (!updated?.amountReview) throw new Error("Missing review");
  await confirmAmount(viewer, owned.id, {
    ...input,
    version: updated.amountReview.version,
    amount: 130000000,
  });
  expect(await read()).toMatchObject({
    status: "draft",
    amountReview: { confirmed: true, blockers: [] },
  });
  expect((await publish()).status).toBe("published");
  await expect(confirmAmount(viewer, owned.id, input)).rejects.toMatchObject({
    status: 409,
  });
});
it("invalidates even on a round trip through reconstruction and direct updates", async () => {
  const { viewer, input, owned, conversation, publish, read } = await draft();
  await confirmAmount(viewer, owned.id, input);
  await writeConversationTender(conversation, "history-analyst", [
    { part: "budget", value: { available: 130000000 } },
  ]);
  await db
    .update(tenders)
    .set({ data: { ...demoTender, budget: { available: input.amount } } })
    .where(eq(tenders.id, owned.id));
  expect((await read())?.amountReview?.confirmed).toBe(false);
  await expect(confirmAmount(viewer, owned.id, input)).rejects.toMatchObject({
    status: 409,
  });
  await expect(publish()).rejects.toMatchObject({ status: 422 });
  await expect(
    db
      .update(tenders)
      .set({ status: "published", publishedAt: new Date() })
      .where(eq(tenders.id, owned.id)),
  ).rejects.toThrow();
});
it("keeps independent blockers and rejects confirmation of a missing budget", async () => {
  const { viewer, input, owned, conversation, publish, read } = await draft();
  await writeConversationTender(conversation, "user", [
    { part: "criteria", value: { items: [] } },
  ]);
  await confirmAmount(viewer, owned.id, input);
  await expect(publish()).rejects.toMatchObject({ status: 422 });
  await registerConversationNeed(conversation, {
    previousTender: "1234-56-LP25",
    changes: [],
  });
  const review = (await read())?.amountReview;
  if (!review) throw new Error("Missing review");
  expect(review.amount).toBeNull();
  await expect(
    confirmAmount(viewer, owned.id, { ...input, version: review.version }),
  ).rejects.toMatchObject({ status: 409 });
});

it("tracks a changed need before reconstruction and preserves a manual budget in the need", async () => {
  const { viewer, owned, conversation, read } = await draft();
  const previousTender = "1234-56-LP25";
  await registerConversationNeed(conversation, { previousTender, changes: [] });
  const first = await read();
  if (!first?.amountReview) throw new Error("Missing review");
  await changeAmount(viewer, owned.id, {
    amount: 125000000,
    version: first.amountReview.version,
  });
  const saved = await read();
  if (!saved?.amountReview) throw new Error("Missing review");
  await confirmAmount(viewer, owned.id, {
    confirmed: true,
    amount: 125000000,
    version: saved.amountReview.version,
  });
  const [row] = await db.select().from(tenders).where(eq(tenders.id, owned.id));
  expect(row.need?.changes).toEqual([
    { dimension: "budget", value: 125000000 },
  ]);
  await registerConversationNeed(conversation, {
    previousTender,
    changes: [{ dimension: "budget", value: 130000000 }],
  });
  expect(await read()).toMatchObject({
    amountReview: { amount: 130000000, confirmed: false },
  });
});

it("keeps the interview and final amount in sync without carrying consent across edits", async () => {
  const { viewer, owned, conversation, read } = await draft();
  const previousTender = "121-4-LR25";
  await registerConversationNeed(conversation, {
    previousTender,
    guided: true,
    changes: [],
  });
  const initial = await read();
  if (!initial?.review || !initial.amountReview)
    throw new Error("Missing reviews");
  await expect(
    changeAmount(viewer, owned.id, {
      version: initial.amountReview.version,
      amount: 0,
    }),
  ).rejects.toMatchObject({ status: 422 });
  await changeAmount(viewer, owned.id, {
    version: initial.amountReview.version,
    amount: 125000000,
  });
  const saved = await read();
  expect(saved?.review?.answers.budget).toBe(125000000);
  if (!saved?.review || !saved.amountReview) throw new Error("Missing reviews");
  await confirmAmount(viewer, owned.id, {
    version: saved.amountReview.version,
    amount: 125000000,
    confirmed: true,
  });
  const edit = (
    revision: number,
    answers: { budget?: number; objective?: string },
  ) => editReview(conversation, { revision, answers, edits: [] });
  await expect(
    edit(initial.review.revision, { budget: 500000000 }),
  ).rejects.toMatchObject({ status: 409 });
  await edit(saved.review.revision, { objective: "Mantención preventiva" });
  const revised = await read();
  expect(revised?.amountReview).toMatchObject({
    amount: 125000000,
    confirmed: true,
  });
  if (!revised?.review) throw new Error("Missing interview");
  await edit(revised.review.revision, { budget: 130000000 });
  expect((await read())?.amountReview).toMatchObject({
    amount: 130000000,
    confirmed: false,
  });
  const [stored] = await db
    .select()
    .from(tenders)
    .where(eq(tenders.id, owned.id));
  expect(stored.need?.changes).toContainEqual({
    dimension: "budget",
    value: 130000000,
  });
  await registerConversationNeed(conversation, { previousTender, changes: [] });
  expect((await read())?.amountReview?.amount).toBe(130000000);
  await registerConversationNeed(conversation, {
    previousTender,
    changes: [{ dimension: "budget", value: 140000000 }],
  });
  expect(await read()).toMatchObject({
    review: {
      answers: { budget: 140000000, objective: "Mantención preventiva" },
    },
    amountReview: { amount: 140000000, confirmed: false },
  });
  const current = await read();
  await registerConversationNeed(conversation, {
    previousTender,
    changes: [{ dimension: "budget", value: 140000000 }],
  });
  expect((await read())?.review?.revision).toBe(current?.review?.revision);
  await registerConversationNeed(conversation, {
    previousTender,
    changes: [{ dimension: "budget" }],
  });
  const cleared = await read();
  expect(cleared?.review?.answers.budget).toBeUndefined();
  expect(cleared?.amountReview?.amount).toBeNull();
});
