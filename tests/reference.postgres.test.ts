import { item, removalFiles, removalPlan } from "./removal";
import { afterAll, expect, it, vi, afterEach } from "vitest";
import { profiles } from "../src/profile";
import { runTurn } from "../src/server/agent";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { conversations } from "../src/server/schema";
import {
  readFicha,
  registerConversationNeed,
  savePreparation,
  writeConversationTender,
  readConversationTender,
} from "../src/server/tender-store";
import { demoTender } from "../src/tenders/demo";
import { pricingFiles } from "./reference-fixture";
import { fakeModel } from "./fake-model";

afterAll(() => db.$client.end());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function setup() {
  const ownerId = crypto.randomUUID();
  await db.insert(user).values({
    id: ownerId,
    name: "Test",
    email: ownerId + "@example.invalid",
    role: "buyer",
  });
  const [chat] = await db
    .insert(conversations)
    .values({ userId: ownerId })
    .returning({ id: conversations.id });
  const conversation = { ...chat, ownerId };
  await registerConversationNeed(conversation, {
    previousTender: "123-1-LR25",
    changes: [],
  });
  const files = pricingFiles();
  const turn = (text: string, mode = "demo", owner = ownerId) =>
    runTurn(
      {
        text,
        conversationId: chat.id,
        ownerId: owner,
        history: [],
        artifact: null,
        files,
      },
      profiles.kai,
      AbortSignal.timeout(20000),
      () => {},
      mode,
    );
  const read = async () => (await readConversationTender(conversation))?.data;
  return { turn, read, conversation, files };
}
const ask =
  "Revisa los precios de la mano de obra, el hormigón y el cerco instalado";
it("keeps APU reviews separate from publication and final budget consent", async () => {
  const { turn, conversation, read } = await setup();
  await writeConversationTender(conversation, "user", [
    { part: "budget", value: { available: 125000000 } },
  ]);
  await turn(ask);
  await turn("APU precio jornal 48000");
  const before = await read();
  expect(before?.costing?.study?.lines[0].review).toMatchObject({
    value: 48000,
  });
  const reply = await turn("Revisa los precios y publica la Licitación");
  expect(reply.text).toContain("revisión final");
  expect(await read()).toEqual(before);
  expect(await readFicha(conversation.id)).toMatchObject({
    status: "draft",
    amountReview: { amount: 125000000, confirmed: false },
  });
});

it("reopens a private price study and accepts decisions only from buyer turns", async () => {
  const { turn, read, conversation } = await setup();
  const response = await turn(ask);
  expect(response.text).toContain("$45.000");
  expect(response.text).toContain("÷ 3");
  expect(response.text).toContain("B.pdf · p. 6");
  expect(response.text).toContain("https://example.invalid/");
  expect(response.text).toContain("simulada");
  expect(
    (await turn("APU precio jornal 48000", "demo", crypto.randomUUID())).text,
  ).not.toContain("48.000");
  await turn("APU precio jornal 48000");
  await turn("APU precio hormigon 95000");
  await turn(ask);
  const data = await read();
  const study = data?.costing?.study;
  expect(study?.lines[0]).toMatchObject({
    mean: 45000,
    review: { by: conversation.ownerId, value: 48000 },
  });
  expect(study?.lines[1].review).toMatchObject({ value: 95000 });
  expect(data).not.toHaveProperty("budget");
  await registerConversationNeed(conversation, {
    previousTender: "222-2-LR25",
    changes: [],
  });
  expect(await read()).not.toHaveProperty("costing");
});
it("delegates only calculation to the estimator with a simulated model", async () => {
  const { turn, read } = await setup();
  const requests = fakeModel((request) => {
    if (request.messages.some((m) => m.role === "tool"))
      return { text: "Revisa los precios." };
    return request.system.includes("You are the budget estimator")
      ? { call: "estimatePrices", args: {} }
      : {
          call: "delegate",
          args: { subagent: "budget-estimator", task: "Cotiza" },
        };
  });
  await turn(ask, "live");
  expect(
    requests.find((r) => r.system.includes("You are the budget estimator"))
      ?.tools,
  ).toEqual(["estimatePrices"]);
  expect((await read())?.costing?.study?.lines[2]).toMatchObject({
    mean: null,
    review: { pending: { role: "procurement" } },
  });
});

it.each([
  ["Retiro de residuos", "$193.200"],
  ["Excavación", "Falta el rendimiento"],
])(
  "finishes Bases and Anexos with %s as evidence, then changes only costing",
  async (description, expected) => {
    const { turn, read, conversation, files } = await setup();
    files.splice(0, files.length, ...removalFiles(description));
    await writeConversationTender(conversation, "user", [
      { part: "items", value: [item] },
      {
        part: "requirement",
        value: {
          objective: "Limpiar la comuna.",
          scope: "Retirar residuos.",
          exclusions: [],
        },
      },
    ]);
    const result = await turn("Prepara las Bases para retirar 10 m³");
    expect(result.text).toContain("Bases y Anexos");
    expect(result.text).toContain(expected);
    const before = await read();
    expect(before?.bases?.technical.length).toBeGreaterThan(0);
    expect(before?.annexes?.length).toBeGreaterThan(0);
    const updated = await turn("APU rendimiento camion 0,12");
    expect(updated.text).toContain("$220.800");
    expect(await read()).toEqual({
      ...before,
      costing: expect.objectContaining({ referenceBudget: 220800 }),
    });
  },
);

it("recalculates the internal opportunity in chat and leaves the available amount intact", async () => {
  const { turn, read, conversation, files } = await setup();
  const items = [
    item,
    { ...item, id: "otros", description: "Traslado", quantity: 1 },
  ];
  files.splice(0, files.length, ...removalFiles());
  files[0].pages = [JSON.stringify({ ...removalPlan, budgetScope: items })];
  const supplies = [
    {
      kind: "labor" as const,
      description: "Cuadrilla",
      unit: "día",
      yield: 1,
      price: {
        amount: 106800,
        source: { kind: "user" as const, correctedOn: "2026-12-19" },
      },
    },
  ];
  await writeConversationTender(conversation, "user", [
    { part: "items", value: items },
    { part: "budget", value: { available: 350000 } },
    {
      part: "previousTender",
      value: {
        ...demoTender.previousTender,
        estimatedAmount: 280000,
        awardedAmount: 250000,
      },
    },
    {
      part: "costing",
      value: {
        apu: { otros: { supplies, overheadPct: 0, profitPct: 0 } },
        referenceBudget: 106800,
      },
    },
  ]);
  const before = await turn(ask);
  expect(before.text).toContain("Ahorro potencial provisional · $50.000");
  await turn("APU precio ayudante 48000");
  await turn("APU precio camion 120000");
  const after = await turn("APU rendimiento camion 0,12");
  expect(after.text).toContain("Ahorro potencial · $22.400");
  expect(after.text).toContain("20%");
  expect(await read()).toMatchObject({
    costing: { referenceBudget: 327600 },
    budget: { available: 350000 },
  });
});

it("lets the bases writer fill missing sections without exposing any review operation", async () => {
  const { turn, conversation, read } = await setup();
  await writeConversationTender(conversation, "user", [
    { part: "items", value: [item] },
    {
      part: "requirement",
      value: {
        objective: "Limpiar la comuna.",
        scope: "Retirar residuos.",
        exclusions: [],
      },
    },
  ]);
  const requests = fakeModel((request) => {
    if (request.messages.some((m) => m.role === "tool"))
      return { text: "Preparé las Bases." };
    return request.system.includes("You are the bases writer")
      ? { call: "draftSections", args: {} }
      : {
          call: "delegate",
          args: { subagent: "bases-writer", task: "Redacta" },
        };
  });
  await turn("Prepara las Bases", "live");
  expect(
    requests.find((r) => r.system.includes("You are the bases writer"))?.tools,
  ).toEqual(["draftSections", "proposeClause", "readClauses", "readTender"]);
  const data = await read();
  expect(data?.bases).toHaveProperty("technical");
  expect(data).not.toHaveProperty("costing");
});

it("rejects a stale estimate and a forged conversation selector", async () => {
  const { conversation, read } = await setup();
  const basis = await readConversationTender(conversation);
  if (!basis) throw new Error("Expected draft");
  const change = { part: "costing" as const, value: demoTender.costing };
  const signal = AbortSignal.timeout(2000);
  await expect(
    savePreparation(
      { ...conversation, id: crypto.randomUUID() },
      basis,
      change,
      signal,
    ),
  ).rejects.toThrow("cambió");
  await writeConversationTender(conversation, "user", [
    { part: "budget", value: { available: 300000 } },
  ]);
  await expect(
    savePreparation(conversation, basis, change, signal),
  ).rejects.toThrow("cambió");
  expect(await read()).toEqual({ budget: { available: 300000 } });
});

it("keeps an explicit price request out of the guided Recompra answers", async () => {
  const { conversation, files, read } = await setup();
  const input = {
    conversationId: conversation.id,
    ownerId: conversation.ownerId,
    artifact: null,
  };
  const signal = AbortSignal.timeout(5000);
  const { demo } = profiles.kai;
  if (!demo) throw new Error("Expected KAI demo");
  const opening = await demo(
    {
      ...input,
      text: "Quiero volver a licitar la limpieza de quebradas 123-1-LR25",
      files: [],
      history: [],
    },
    signal,
    () => {},
  );
  if (!opening) throw new Error("Expected an interview");
  expect(opening.text).toContain("¿Qué objetivo");
  const before = await readConversationTender(conversation);
  const quote = await demo(
    {
      ...input,
      text: ask,
      files,
      history: [{ role: "assistant", text: opening.text }],
    },
    signal,
    () => {},
  );
  expect(quote).toMatchObject({ text: expect.stringContaining("$45.000") });
  expect(await read()).toHaveProperty("costing.study");
  expect(await readConversationTender(conversation)).toMatchObject({
    need: before?.need,
  });
});
