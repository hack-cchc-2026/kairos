import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reconstructTender } from "../src/profile/kai/history-analyst";
import { registerNeed } from "../src/profile/kai/tender";
import {
  noPaidCalls,
  type Caller,
  type ToolContext,
} from "../src/profile/schemas";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations } from "../src/server/schema";
import { admit, readThread } from "../src/server/store";
import { writeConversationTender } from "../src/server/tender-store";
import { pageKey, type DocumentText } from "../src/shared/contracts";
import { citedData, previous } from "../src/tenders/demo-previous";
import { readPreviousTender } from "./previous-tender";
import { rebuiltPrevious } from "./rebuilt";

const buyer = {
  id: crypto.randomUUID(),
  name: "Abastecimiento de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
};

const kai: Caller = { agent: "kai", subagent: null };
const analyst: Caller = { agent: "kai", subagent: "history-analyst" };

beforeAll(async () => {
  await db.insert(user).values(buyer);
});

afterAll(() => db.$client.end());

const conversation = async () => {
  const [row] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning({ id: conversations.id });

  return { id: row.id, ownerId: buyer.id };
};

const attach = async (id: string) => {
  const files: DocumentText[] = (await readPreviousTender()).map((file) => ({
    ...file,
    id: crypto.randomUUID(),
  }));

  await admit(
    id,
    {
      requestId: crypto.randomUUID(),
      inputHash: "hash",
      text: "Recompra de la licitación 2345-96-LR26.",
      model: "demo",
      timeoutMs: 60000,
    },
    files,
  );

  return files;
};

const context = (
  caller: Caller,
  chat: ToolContext["conversation"],
  files: DocumentText[],
): ToolContext => ({
  signal: AbortSignal.timeout(10000),
  caller,
  conversation: chat,
  files,
  paid: noPaidCalls,
});

describe("the Ficha of a KAI conversation", () => {
  it("is absent until KAI registers the need", async () => {
    const chat = await conversation();

    expect((await readThread(chat.id)).tender).toBeNull();
  });

  it("names the previous tender only by a registered tender code", async () => {
    const coded = await conversation();
    const loose = await conversation();
    const files = await attach(coded.id);

    expect((await readThread(coded.id)).previousTenderCode).toBeUndefined();
    await registerNeed.run(
      { previousTender: "2345-96-LR26", changes: [] },
      context(kai, coded, files),
    );
    await registerNeed.run(
      { previousTender: "la del año pasado; pide el código", changes: [] },
      context(kai, loose, await attach(loose.id)),
    );

    expect((await readThread(coded.id)).previousTenderCode).toBe(
      "2345-96-LR26",
    );
    expect((await readThread(loose.id)).needRegistered).toBe(true);
    expect((await readThread(loose.id)).previousTenderCode).toBeUndefined();
  });

  it("shows the reconstructed data with the file name and page text of each source", async () => {
    const chat = await conversation();
    const files = await attach(chat.id);

    await registerNeed.run(
      { previousTender: "2345-96-LR26", changes: [] },
      context(kai, chat, files),
    );
    await reconstructTender.run(
      { facts: citedData(files.map((file) => file.id)) },
      context(analyst, chat, files),
    );

    const ficha = (await readThread(chat.id)).tender;
    const names = new Map(files.map((file) => [file.id, file.name]));

    expect(ficha?.status).toBe("draft");
    expect(ficha?.data).toEqual({
      ...previous,
      previousTender: rebuiltPrevious,
      budget: {
        available: { pending: { role: "finance", reason: expect.any(String) } },
      },
    });
    expect(Object.keys(ficha?.sources ?? {})).toHaveLength(
      citedData(files.map((file) => file.id)).length,
    );

    for (const source of Object.values(ficha?.sources ?? {})) {
      expect(source.name).toBe(names.get(source.attachmentId));
      expect(ficha?.pages[pageKey(source)]).toBe(
        files.find((file) => file.id === source.attachmentId)?.pages[
          source.page - 1
        ],
      );
    }

    expect(ficha?.sources["previousTender.awardedAmount"]).toMatchObject({
      name: "2345-96-LR26 acta de adjudicación (sintético).pdf",
      page: 1,
    });
  });

  it("drops a source whose page belongs to another conversation", async () => {
    const chat = await conversation();
    const other = await conversation();
    const [foreign] = await attach(other.id);

    await registerNeed.run(
      { previousTender: "2345-96-LR26", changes: [] },
      context(kai, chat, []),
    );
    await writeConversationTender(chat, "history-analyst", [
      {
        part: "sources",
        value: {
          "general.name": {
            attachmentId: foreign.id,
            page: 1,
            quote: foreign.pages[0].slice(0, 40),
          },
        },
      },
    ]);

    const ficha = (await readThread(chat.id)).tender;

    expect(ficha?.sources).toEqual({});
    expect(ficha?.pages).toEqual({});
  });
});

it("reports the same saved plan to KAI and the buyer before and after reconstruction", async () => {
  const chat = await conversation();
  const files = await attach(chat.id);
  await registerNeed.run(
    { previousTender: "2345-96-LR26", changes: [] },
    context(kai, chat, files),
  );
  const thread = await readThread(chat.id);
  expect(thread.needRegistered).toBe(true);
  expect(thread.files.filter((f) => f.processed)).toHaveLength(files.length);
  const { readTender } = await import("../src/profile/kai/tender");
  const { workspaceOf } = await import("../src/workspace/workspace");
  const snapshot = async () => {
    const saved = await readThread(chat.id);
    const { stages } = workspaceOf({
      agent: "KAI",
      thread: saved,
      title: saved.title,
      technical: null,
      offer: null,
    });
    const result = await readTender.run({}, context(kai, chat, files));
    expect(result.plan).toEqual(
      stages.map(({ name, status, reason }) => ({ name, status, reason })),
    );
    return stages.find((row) => row.id === "opportunity")?.status;
  };
  expect(await snapshot()).toBe("current");
  await reconstructTender.run(
    { facts: citedData(files.map((f) => f.id)) },
    context(analyst, chat, files),
  );
  expect(await snapshot()).toBe("done");
  expect(
    (await readThread(chat.id)).historicalAmounts?.remaining,
  ).toBeGreaterThan(0);
  const other = await readTender.run(
    {},
    context(kai, { ...chat, ownerId: crypto.randomUUID() }, []),
  );
  expect(other.tender).toBeNull();
  expect(other.plan).toBeUndefined();
});

it("answers a status question from the plan without a model or a second progress table", async () => {
  const chat = await conversation();
  const files = await attach(chat.id);
  await registerNeed.run(
    { previousTender: "2345-96-LR26", changes: [] },
    context(kai, chat, files),
  );
  const { kai: profile } = await import("../src/profile/kai");
  const ask = (text: string) =>
    profile.command?.(
      {
        text,
        ownerId: chat.ownerId,
        conversationId: chat.id,
        files,
        history: [],
        artifact: null,
      },
      AbortSignal.timeout(5000),
      () => {},
    );
  const result = await ask("¿Cómo va la licitación?");
  expect(result?.text).toContain("3 de 9");
  expect(result?.text).toContain("Reconstruir licitación anterior");
  expect(result?.text).toContain(files.length + " adjuntos procesados");
  expect(result?.text).not.toContain("|");
  expect(
    await ask("¿Cómo va la licitación? Cambia el plazo a 12 meses."),
  ).toBeUndefined();
});

it("takes a reconstructed draft through final review with unanswered decisions", async () => {
  const chat = await conversation();
  const files = await attach(chat.id);
  const { kai: profile } = await import("../src/profile/kai");
  const { readPlan } = await import("../src/profile/kai/work-plan");
  const { readConversationTender } = await import("../src/server/tender-store");
  const activities: string[] = [];
  const advance = (text: string, ownerId = chat.ownerId) =>
    profile.command?.(
      {
        text,
        ownerId,
        conversationId: chat.id,
        files,
        history: [],
        artifact: null,
      },
      AbortSignal.timeout(5000),
      (event) => {
        if (event.type === "activity") activities.push(event.label);
      },
    );
  const order = "Avanzá hasta la revisión final";
  await registerNeed.run(
    { previousTender: "2345-96-LR26", changes: [] },
    context(kai, chat, files),
  );
  expect(await advance(order)).toBeUndefined();
  await reconstructTender.run(
    {
      facts: citedData(files.map((f) => f.id)).filter(
        (f) =>
          !f.path.startsWith("general.") &&
          !f.path.startsWith("requirement.exclusions"),
      ),
    },
    context(analyst, chat, files),
  );
  const before = await readConversationTender(chat);
  expect(before?.data.general).toBeUndefined();
  expect(
    await advance("¿Podemos avanzar hasta la revisión final?"),
  ).toBeUndefined();
  expect(await advance(order, crypto.randomUUID())).toBeUndefined();
  expect(activities).toEqual([]);
  const result = await advance(order);
  expect(result?.text).toContain("Revisión final");
  expect(result?.text).not.toMatch(/\b1 (?:advertencias|Hallazgos)\b/);
  expect(activities).toEqual([
    "bases-writer · draftSections",
    "consistency-reviewer",
  ]);
  const after = await readConversationTender(chat);
  expect(after?.data.bases?.technical.length).toBeGreaterThan(0);
  expect(after?.data.bases?.administrative.length).toBeGreaterThan(0);
  expect(after?.data.annexes?.length).toBeGreaterThan(0);
  expect(after?.data.findings).toBeDefined();
  expect(after?.data.budget).toEqual(before?.data.budget);
  expect(after?.data.sources).toEqual(before?.data.sources);
  expect(after?.status).toBe("draft");
  const plan = await readPlan(chat);
  expect(
    plan.filter((row) => row.status === "current").map((row) => row.name),
  ).toEqual(["Revisión final"]);
  expect(
    plan.filter((row) => row.status === "review").map((row) => row.name),
  ).toEqual(
    expect.arrayContaining([
      "Validar antecedentes",
      "Presupuesto disponible",
      "Montos anteriores",
      "Revisar bases",
    ]),
  );
  const status = await advance("¿Cómo vamos?");
  const final = plan.find((row) => row.name === "Revisión final");
  expect(final?.reason).toContain("Última revisión de KAI");
  expect(status?.text).toContain(final?.reason);
  const tender = (await readThread(chat.id)).tender;
  expect(tender?.confirmed).toEqual([]);
  expect(tender?.amountReview?.confirmed).toBe(false);
  expect(tender?.amountReview?.blockers.length).toBeGreaterThan(0);
  await advance("Avanza hasta la revisión final.");
  expect((await readConversationTender(chat))?.data).toEqual(after?.data);
});
