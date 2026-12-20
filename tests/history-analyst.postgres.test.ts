import "dotenv/config";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { profiles } from "../src/profile";
import { runTurn } from "../src/server/agent";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { verifySources } from "../src/server/files";
import { conversations } from "../src/server/schema";
import { readConversationTender } from "../src/server/tender-store";
import { citedData, previous } from "../src/tenders/demo-previous";
import { findPending } from "../src/tenders/rules";
import { fakeModel, type ModelRequest } from "./fake-model";
import { readPreviousTender } from "./previous-tender";
import { rebuiltPrevious } from "./rebuilt";

const buyer = {
  id: crypto.randomUUID(),
  name: "Abastecimiento de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
};

beforeAll(async () => {
  await db.insert(user).values(buyer);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$client.end());

const fromAnalyst = (request: ModelRequest) =>
  request.system.includes("You are the history-analyst of KAI");

const toolResults = (request: ModelRequest) =>
  request.messages.filter((message) => message.role === "tool").length;

it("keeps the cited objective on a change of duration after reusing a tender", async () => {
  const [chat] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning();
  const input = {
    conversationId: chat.id,
    ownerId: buyer.id,
    files: (await readPreviousTender()).map((file) => ({
      ...file,
      id: crypto.randomUUID(),
    })),
    artifact: null,
  };
  const script = [
    { call: "readTender", args: {} },
    {
      call: "registerNeed",
      args: {
        previousTender: previous.previousTender.code,
        changes: [{ dimension: "deadlines", value: 18 }],
      },
    },
    { call: "readTender", args: {} },
  ];
  const requests = fakeModel(
    (request) =>
      script[toolResults(request)] ?? { text: "Actualicé el plazo." },
  );
  const signal = AbortSignal.timeout(20000);
  const text = "Reutiliza la licitación anterior de limpieza de quebradas.";
  const opening = await runTurn(
    { ...input, recovered: { by: "wording" }, text, history: [] },
    profiles.kai,
    signal,
    () => {},
    "live",
  );
  expect(requests).toHaveLength(0);
  await runTurn(
    {
      ...input,
      text: "Cambia solo la duración del contrato a 18 meses.",
      history: [
        { role: "user", text },
        { role: "assistant", text: opening.text },
      ],
    },
    profiles.kai,
    signal,
    () => {},
    "live",
  );
  const stored = await readConversationTender({
    id: chat.id,
    ownerId: buyer.id,
  });
  expect(stored?.data.general?.contract.durationMonths).toBe(18);
  expect(stored?.data.requirement?.objective).toBe(
    previous.requirement.objective,
  );
  expect(stored?.data.sources?.["requirement.objective"]).toBeDefined();
  expect(
    stored?.data.sources?.["general.contract.durationMonths"],
  ).toBeUndefined();
  expect(requests[1].messages.at(-1)?.content).toContain(
    previous.requirement.objective,
  );
  expect(requests[0].system).toContain("materialsOnly");
  expect(requests[0].system).not.toContain("¿Qué objetivo tiene la limpieza");
});

it("lets KAI delegate the previous tender to the history-analyst, which leaves the Ficha with a verified source per datum", async () => {
  const files = await readPreviousTender();
  const facts = citedData(files.map((file) => file.id));
  const [chat] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning({ id: conversations.id });
  const analystScript = [
    { call: "readTender", args: {} },
    { call: "readPages", args: { id: files[3].id, page: 1, offset: 0 } },
    { call: "reconstructTender", args: { facts } },
  ];
  const kaiScript = [
    {
      call: "registerNeed",
      args: {
        previousTender: "2345-96-LR26",
        changes: [{ dimension: "quantities" }],
      },
    },
    {
      call: "delegate",
      args: {
        subagent: "history-analyst",
        task: "Reconstruí la licitación anterior 2345-96-LR26 desde los PDF adjuntos.",
      },
    },
  ];
  const requests = fakeModel((request) => {
    const script = fromAnalyst(request) ? analystScript : kaiScript;
    const step = script[toolResults(request)];

    if (step) return step;

    return fromAnalyst(request)
      ? { text: "Licitación anterior registrada." }
      : { text: "Dejé la Ficha en borrador." };
  });

  const result = await runTurn(
    {
      conversationId: chat.id,
      ownerId: buyer.id,
      text: "Recompra del servicio de limpieza de quebradas. Las cantidades cambian.",
      history: [],
      files,
      artifact: null,
    },
    profiles.kai,
    AbortSignal.timeout(20000),
    () => {},
    "live",
  );

  expect(result.text).toBe("Dejé la Ficha en borrador.");

  const analystTools = requests.find(fromAnalyst)?.tools;

  expect(analystTools).toEqual([
    "cite",
    "readPages",
    "readStatedFacts",
    "readTender",
    "reconstructTender",
    "searchPages",
  ]);

  const tender = await readConversationTender({
    id: chat.id,
    ownerId: buyer.id,
  });
  const sources = tender?.data.sources ?? {};

  expect(tender?.status).toBe("draft");
  expect(tender?.data).toMatchObject({
    requirement: previous.requirement,
    previousTender: rebuiltPrevious,
    general: previous.general,
  });
  expect(Object.keys(sources).sort()).toEqual(
    facts
      .map((entry) => entry.path)
      .filter((path) => !path.endsWith(".quantity"))
      .sort(),
  );
  expect(verifySources(Object.values(sources), files)).toHaveLength(
    Object.keys(sources).length,
  );
  expect(findPending(tender?.data).map((issue) => issue.message)).toEqual([
    "Dato pendiente: procurement.",
    "Dato pendiente: procurement.",
    "Dato pendiente: procurement.",
    ...previous.items.map(() => "Dato pendiente: requester."),
    "Dato pendiente: finance.",
  ]);

  const report = requests.filter(fromAnalyst).at(-1)?.messages.at(-1)?.content;

  expect(report).toContain('"dimension":"quantities"');
  expect(report).toContain('"role":"requester"');
});

it("K4 exercises the connected tool path twice with a simulated model in Chilean Spanish", async () => {
  const [chat] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning({ id: conversations.id });
  const prompt =
    "Mantén la limpieza del cauce, pero esta vez excluye el retiro de árboles";
  const quote = "Limpieza del cauce y retiro de árboles";
  const code = "121-4-LR25";
  const files = [
    { id: "original", name: "Bases técnicas", pages: [code + "\n" + quote] },
  ];
  const task = {
    call: "delegate",
    args: {
      subagent: "history-analyst",
      task: "Reconstruye la Ficha con el alcance registrado.",
    },
  };
  const script = [
    {
      call: "registerNeed",
      args: {
        previousTender: code,
        changes: [{ dimension: "scope", value: "Limpieza del cauce" }],
        exclusions: ["Retiro de árboles"],
      },
    },
    task,
    task,
  ];
  const requests = fakeModel((request) => {
    if (!fromAnalyst(request))
      return (
        script[toolResults(request)] ?? {
          text: "Conservé la limpieza y excluí el retiro de árboles.",
        }
      );
    if (toolResults(request)) return { text: "Reconstrucción registrada." };
    return {
      call: "reconstructTender",
      args: {
        facts: [
          {
            path: "requirement.scope",
            value: quote,
            citation: { attachmentId: "original", page: 1, quote },
          },
        ],
      },
    };
  });
  const result = await runTurn(
    {
      conversationId: chat.id,
      ownerId: buyer.id,
      text: prompt,
      history: [],
      files,
      artifact: null,
    },
    profiles.kai,
    AbortSignal.timeout(20000),
    () => {},
    "live",
  );
  expect(result.text).not.toContain("¿");
  expect(requests.filter(fromAnalyst)).toHaveLength(4);
  for (const r of requests) expect(r.tools).not.toContain("writeTender");
  expect(requests[0].system).toContain("Chilean Spanish with tuteo");
  const tender = await readConversationTender({
    id: chat.id,
    ownerId: buyer.id,
  });
  expect(tender?.data.requirement).toMatchObject({
    scope: "Limpieza del cauce",
    exclusions: ["Retiro de árboles"],
  });
  expect(tender?.status).toBe("draft");
  expect(files[0].pages[0]).toContain(quote);
});
