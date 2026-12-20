import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  readTender,
  registerNeed,
  writeTender,
} from "../src/profile/kai/tender";
import {
  noPaidCalls,
  type Caller,
  type ToolContext,
} from "../src/profile/schemas";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, tenders } from "../src/server/schema";
import { confirmDemoBudget } from "./confirm-budget";
import { writeConversationTender } from "../src/server/tender-store";
import { demoTender } from "../src/tenders/demo";
import { tenderWrite } from "../src/tenders/schema";
import type { Need } from "../src/tenders/history";

const account = (name: string) => ({
  id: crypto.randomUUID(),
  name,
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
});

const owner = account("Comprador");
const stranger = account("Otro comprador");

const kai: Caller = { agent: "kai", subagent: null };
const analyst: Caller = { agent: "kai", subagent: "history-analyst" };
const estimator: Caller = { agent: "kai", subagent: "budget-estimator" };

const need: Need = { previousTender: "2345-96-LR26", changes: [] };

const conversation = async (ownerId: string) => {
  const [row] = await db
    .insert(conversations)
    .values({ userId: ownerId })
    .returning({ id: conversations.id });

  return { id: row.id, ownerId };
};

const context = (
  caller: Caller,
  scope: ToolContext["conversation"],
): ToolContext => ({
  signal: AbortSignal.timeout(10000),
  caller,
  conversation: scope,
  files: [],
  paid: noPaidCalls,
});

beforeAll(async () => {
  await db.insert(user).values([owner, stranger]);
});

afterAll(() => db.$client.end());

describe("the draft tender of a KAI conversation", () => {
  it("is created once when KAI registers the need, and a new need replaces the old one", async () => {
    const chat = await conversation(owner.id);
    const first = await registerNeed.run(need, context(kai, chat));
    const changed: Need = {
      ...need,
      changes: [{ dimension: "deadlines", value: 24 }],
    };
    const again = await registerNeed.run(changed, context(kai, chat));

    expect(first).toMatchObject({ awaitingRebuild: [] });
    // Without a general part the new deadline waits in the need for a rebuild.
    expect(again).toEqual({
      ...first,
      awaitingRebuild: ["deadlines"],
      notSaved: expect.stringContaining("no general part"),
    });
    expect(
      await db
        .select()
        .from(tenders)
        .where(eq(tenders.conversationId, chat.id)),
    ).toHaveLength(1);
    expect(await readTender.run({}, context(analyst, chat))).toEqual({
      tender: { status: "draft", need: changed, data: {} },
    });
  });

  it("is read only through the conversation and owner of the context", async () => {
    const chat = await conversation(owner.id);
    const other = await conversation(owner.id);

    await registerNeed.run(need, context(kai, chat));

    expect(await readTender.run({}, context(kai, other))).toEqual({
      tender: null,
    });
    expect(
      await readTender.run(
        {},
        context(kai, { id: chat.id, ownerId: stranger.id }),
      ),
    ).toEqual({ tender: null });
  });

  it("writes a part in the caller's scope and refuses one outside it, keeping the data", async () => {
    const chat = await conversation(owner.id);

    await registerNeed.run(need, context(kai, chat));

    expect(
      await writeTender.run(
        { write: { part: "costing", value: demoTender.costing } },
        context(estimator, chat),
      ),
    ).toEqual({ written: "costing" });
    await expect(
      writeTender.run(
        { write: { part: "general", value: demoTender.general } },
        context(estimator, chat),
      ),
    ).rejects.toThrow("budget-estimator no puede escribir general.");
    await expect(
      writeTender.run(
        { write: { part: "general", value: demoTender.general } },
        context(kai, chat),
      ),
    ).rejects.toThrow("kai no puede escribir general.");

    const read = await readTender.run({}, context(kai, chat));

    expect(read.tender?.data).toEqual({ costing: demoTender.costing });
  });

  it("refuses the history-analyst, which writes only cited facts through reconstructTender", async () => {
    const chat = await conversation(owner.id);

    await registerNeed.run(need, context(kai, chat));
    await expect(
      writeTender.run(
        {
          write: {
            part: "requirement",
            value: {
              objective: "Sin cita.",
              scope: "Sin cita.",
              exclusions: [],
            },
          },
        },
        context(analyst, chat),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect((await readTender.run({}, context(kai, chat))).tender?.data).toEqual(
      {},
    );
  });

  it("tells the caller to wait for the need before any write", async () => {
    const chat = await conversation(owner.id);

    expect(
      await writeTender.run(
        { write: { part: "costing", value: demoTender.costing } },
        context(estimator, chat),
      ),
    ).toEqual({
      rejected: "KAI todavía no registró la necesidad de esta conversación.",
      issues: [],
    });
  });

  it("keeps the need and data of a published tender when KAI registers another code", async () => {
    const chat = await conversation(owner.id);

    await registerNeed.run(need, context(kai, chat));
    // Every part, so the published row stays a valid Licitación for the
    // suites that list published tenders after this one.
    const data = demoTender;
    const draft = await writeConversationTender(
      chat,
      "user",
      Object.entries(data).map(([part, value]) =>
        tenderWrite.parse({ part, value }),
      ),
    );
    await confirmDemoBudget(draft);
    await db
      .update(tenders)
      .set({ status: "published", publishedAt: new Date() })
      .where(eq(tenders.id, draft.id));

    await expect(
      registerNeed.run(
        { previousTender: "2345-97-LR26", changes: [] },
        context(kai, chat),
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(await readTender.run({}, context(kai, chat))).toEqual({
      plan: expect.arrayContaining([
        expect.objectContaining({ name: "Revisión final", status: "done" }),
      ]),
      tender: {
        status: "published",
        need,
        data,
      },
    });
  });

  it("refuses a conversation of another account", async () => {
    const chat = await conversation(stranger.id);

    await expect(
      registerNeed.run(need, context(kai, { id: chat.id, ownerId: owner.id })),
    ).rejects.toThrow("Conversación no disponible.");
  });
});
