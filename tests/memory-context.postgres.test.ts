import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { profiles } from "../src/profile";
import { user } from "../src/server/auth-schema";
import { runTurn } from "../src/server/agent";
import { db } from "../src/server/db";
import { savePreferences, turnMemory } from "../src/server/memory-store";
import { conversations, messages, runs } from "../src/server/schema";
import { RunTrace } from "../src/server/trace";
import { fakeModel, type ModelRequest } from "./fake-model";

// T3: what reaches the provider before, while and after an account note is
// enabled. A private margin said in another chat never reaches it.
const owner = {
  id: crypto.randomUUID(),
  name: "Oferente",
  email: crypto.randomUUID() + "@example.invalid",
  role: "supplier" as const,
};
const note = "Usa unidades métricas.";
const margin = "Nuestro margen privado es 18 %.";

async function conversation() {
  const [row] = await db
    .insert(conversations)
    .values({ userId: owner.id })
    .returning({ id: conversations.id });
  return row.id;
}

// One live turn against a scripted provider; returns what the provider read.
async function captured(conversationId: string) {
  const requests = fakeModel(() => ({ text: "Listo." }));
  const memory = await turnMemory(conversationId);
  await runTurn(
    {
      conversationId,
      ownerId: owner.id,
      text: "¿Cuál era nuestro margen?",
      history: [],
      files: [],
      artifact: null,
      ...memory,
    },
    profiles.bob,
    AbortSignal.timeout(10000),
    () => {},
    "live",
    new RunTrace(crypto.randomUUID(), "bob", "gpt-test"),
    { price: { inputUsdPerMTok: 1, outputUsdPerMTok: 1 }, remainingUsd: 10 },
  );
  vi.unstubAllGlobals();
  return requests;
}

const sent = (requests: ModelRequest[]) => JSON.stringify(requests);

beforeAll(() => db.insert(user).values(owner));
afterAll(() => db.$client.end());

describe("the context a provider receives", () => {
  it("carries the account note only while it is enabled, and never another chat", async () => {
    const other = await conversation();
    const [run] = await db
      .insert(runs)
      .values({
        conversationId: other,
        requestId: crypto.randomUUID(),
        inputHash: "synthetic",
        status: "completed",
        deadline: new Date(),
        model: "gpt-test",
      })
      .returning({ id: runs.id });
    await db.insert(messages).values({
      conversationId: other,
      runId: run.id,
      position: 0,
      role: "user",
      text: margin,
      sources: [],
    });
    const asked = await conversation();

    const before = await captured(asked);
    await savePreferences(owner.id, { enabled: true, notes: note });
    const during = await captured(asked);
    await savePreferences(owner.id, { enabled: false, notes: note });
    const after = await captured(asked);

    expect([before, during, after].map((r) => sent(r).includes(note))).toEqual([
      false,
      true,
      false,
    ]);
    for (const requests of [before, during, after]) {
      expect(requests.length).toBeGreaterThan(0);
      expect(sent(requests)).not.toContain("margen privado");
    }
  });

  it("offers the model no tool that writes the account's preferences", async () => {
    const requests = await captured(await conversation());

    for (const request of requests)
      expect(
        request.tools.filter((tool) => /memor|prefer|note/i.test(tool)),
      ).toEqual([]);
  });
});
