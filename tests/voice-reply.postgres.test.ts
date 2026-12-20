import "dotenv/config";
import { afterAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, messages, runs } from "../src/server/schema";
import { eq, sql } from "drizzle-orm";
import { claimReply, readThread } from "../src/server/store";

async function account() {
  const id = crypto.randomUUID();

  await db.insert(user).values({
    id,
    name: "Cuenta de prueba",
    email: id + "@example.invalid",
    role: "supplier",
  });

  return id;
}

async function thread(userId: string) {
  const [conversation] = await db
    .insert(conversations)
    .values({ userId })
    .returning({ id: conversations.id });
  const [run] = await db
    .insert(runs)
    .values({
      conversationId: conversation.id,
      requestId: crypto.randomUUID(),
      inputHash: "h",
      deadline: new Date(Date.now() + 60000),
      model: "demo",
      status: "completed",
    })
    .returning({ id: runs.id });
  const [question, reply] = await db
    .insert(messages)
    .values([
      {
        conversationId: conversation.id,
        runId: run.id,
        position: 1,
        role: "user",
        text: "Pregunta de prueba",
      },
      {
        conversationId: conversation.id,
        runId: run.id,
        position: 2,
        role: "assistant",
        text: "Respuesta de prueba",
      },
    ])
    .returning({ id: messages.id });

  return { id: conversation.id, question: question.id, reply: reply.id };
}

afterAll(() => db.$client.end());

it("shows the thread's messages with only the fields of the Message contract", async () => {
  const owner = await account();
  const saved = await thread(owner);
  const { messages: shown } = await readThread(saved.id);

  expect(shown.map((message) => Object.keys(message).sort())).toStrictEqual([
    ["createdAt", "id", "role", "sources", "text"],
    ["createdAt", "id", "role", "sources", "text"],
  ]);
});

function claim(conversationId: string, ownerId: string, messageId: string) {
  return claimReply({ conversationId, ownerId, messageId });
}

it("claims the owner's saved reply once and refuses every later claim", async () => {
  const owner = await account();
  const saved = await thread(owner);

  expect(await claim(saved.id, owner, saved.reply)).toStrictEqual({
    state: "claimed",
    text: "Respuesta de prueba",
  });
  expect(await claim(saved.id, owner, saved.reply)).toStrictEqual({
    state: "replay",
  });
  expect(await claim(saved.id, owner, saved.reply)).toStrictEqual({
    state: "replay",
  });
});

it("lets exactly one of many concurrent claims through", async () => {
  const owner = await account();
  const saved = await thread(owner);
  const racers = Array.from({ length: 8 });

  await Promise.all(racers.map(() => db.execute(sql`select pg_sleep(0.05)`)));

  const outcomes = await Promise.all(
    racers.map(() => claim(saved.id, owner, saved.reply)),
  );

  expect(outcomes.filter(({ state }) => state === "claimed")).toHaveLength(1);
  expect(outcomes.filter(({ state }) => state === "replay")).toHaveLength(7);
});

it("never claims the person's own message", async () => {
  const owner = await account();
  const saved = await thread(owner);

  expect(await claim(saved.id, owner, saved.question)).toStrictEqual({
    state: "missing",
  });
  expect(await claim(saved.id, owner, saved.question)).toStrictEqual({
    state: "missing",
  });
});

it("refuses a claim through another owner, thread or id without spending the owner's", async () => {
  const owner = await account();
  const stranger = await account();
  const saved = await thread(owner);
  const other = await thread(owner);
  const theirs = await thread(stranger);
  const missing = { state: "missing" };

  expect(await claim(saved.id, stranger, saved.reply)).toStrictEqual(missing);
  expect(await claim(other.id, owner, saved.reply)).toStrictEqual(missing);
  expect(await claim(other.id, stranger, saved.reply)).toStrictEqual(missing);
  expect(await claim(theirs.id, stranger, saved.reply)).toStrictEqual(missing);
  expect(await claim(saved.id, owner, crypto.randomUUID())).toStrictEqual(
    missing,
  );
  expect(await claim(saved.id, owner, saved.reply)).toMatchObject({
    state: "claimed",
  });
  expect(await claim(saved.id, stranger, saved.reply)).toStrictEqual(missing);
});

it("rejects a speech claim on the person's own message in the database", async () => {
  const owner = await account();
  const saved = await thread(owner);

  await expect(
    db
      .update(messages)
      .set({ speechClaimedAt: new Date() })
      .where(eq(messages.id, saved.question)),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});
