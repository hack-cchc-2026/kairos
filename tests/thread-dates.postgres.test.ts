import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { artifacts, conversations, messages, runs } from "../src/server/schema";
import { readThread } from "../src/server/store";

const account = async (role: "buyer") => {
  const id = crypto.randomUUID();

  await db.insert(user).values({
    id,
    name: "Cuenta de prueba",
    email: id + "@example.invalid",
    role,
  });

  return id;
};

const conversation = async (userId: string, title: string, updatedAt: Date) => {
  const [row] = await db
    .insert(conversations)
    .values({ userId, title, updatedAt })
    .returning({ id: conversations.id });

  return row.id;
};

afterAll(() => db.$client.end());

describe("the stored thread", () => {
  it("carries each message's stored date and the Borrador's author", async () => {
    const owner = await account("buyer");
    const id = await conversation(owner, "Con fechas", new Date());
    const [run] = await db
      .insert(runs)
      .values({
        conversationId: id,
        requestId: crypto.randomUUID(),
        inputHash: "h",
        deadline: new Date(Date.now() + 60000),
        model: "demo",
      })
      .returning({ id: runs.id });
    const createdAt = new Date("2026-12-18T12:01:00.000Z");
    const [stored] = await db
      .insert(messages)
      .values({
        conversationId: id,
        runId: run.id,
        position: 1,
        role: "user",
        text: "Hola",
        createdAt,
      })
      .returning({ id: messages.id });

    await db.insert(artifacts).values({
      conversationId: id,
      documentId: crypto.randomUUID(),
      revision: 1,
      title: "Minuta",
      body: "Texto",
      author: "assistant",
      createdAt,
    });

    const thread = await readThread(id);

    expect(thread.messages).toEqual([
      expect.objectContaining({
        id: stored.id,
        createdAt: createdAt.toISOString(),
      }),
    ]);
    expect(thread.artifact).toMatchObject({
      author: "assistant",
      createdAt: createdAt.toISOString(),
    });
  });

  it("carries the conversation's title", async () => {
    const owner = await account("buyer");
    const id = await conversation(owner, "Limpieza de quebradas", new Date());

    expect((await readThread(id)).title).toBe("Limpieza de quebradas");
  });
});
