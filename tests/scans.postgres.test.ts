import { tables } from "./scan-table";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { conversations, runs } from "../src/server/schema";
import { complete, context, fail, readThread } from "../src/server/store";
import { admitRequest, attachScans } from "../src/server/turn";
import { RunTrace } from "../src/server/trace";
import {
  changeQuantity,
  readFicha,
  registerConversationNeed,
  writeTenderPart,
  readConversationTender,
} from "../src/server/tender-store";
import { reconstructTender } from "../src/profile/kai/history-analyst";
import { noPaidCalls } from "../src/profile/schemas";
import { readStatements } from "../src/tenders/demo-statements";
import { previousTenderDocuments } from "../src/tenders/demo-previous";
import { pdf } from "./pdf.mjs";

afterAll(() => db.$client.end());
afterEach(() => vi.unstubAllEnvs());
const identity = "Licitación pública ID: «2345-96-LR26».";
const general = previousTenderDocuments
  .flatMap((doc) => doc.pages.flat())
  .flatMap(({ datum, text }) =>
    datum?.path.startsWith("general.") &&
    datum.path !== "general.contract.durationMonths"
      ? [text]
      : [],
  );
const pages = [
  identity,
  general.join(" "),
  "Condiciones. Contempla 12.800 m² de rejillas en total.",
  "Tramos.",
  "Licitación antecedente 1: «1234-56-LP25». Plazo del contrato: 48 meses.",
  "Vigencia.",
  "Plazo del contrato: 12 meses.",
];
const body = (requestId: string, scan = tables.get("12.826,8")) => {
  const form = new FormData();
  form.set("requestId", requestId);
  form.set("text", "Reconstruye la Licitación 2345-96-LR26.");
  form.set(
    "files",
    new File(
      [pdf(pages, scan ? { page: 4, hex: scan } : undefined)],
      "bases.pdf",
    ),
  );
  return new Request("http://localhost/test", {
    method: "POST",
    body: form,
    headers: { "content-length": "20000" },
  });
};
function provider(value: string) {
  const blocks = pages.map((content, i) => ({
    type: "Text",
    content,
    bbox: { page: i + 1 },
  }));
  blocks.splice(4, 0, {
    type: "Table",
    bbox: { page: 4 },
    content: JSON.stringify([
      ["Partida", "Descripción", "Cantidad", "Unidad"],
      ["p1", "Tramo norte", "750,9", "m lineales"],
      ["p2", "Tramo sur", value, "m²"],
    ]),
  });
  return vi.fn(async (url: string) =>
    url.endsWith("/upload")
      ? Response.json({ file_id: "reducto://synthetic" })
      : Response.json({
          usage: { num_pages: 7 },
          result: { chunks: [{ blocks }] },
        }),
  );
}
async function setup() {
  vi.stubEnv("AGENT_MODE", "live");
  vi.stubEnv("OPENAI_MODEL", "synthetic");
  vi.stubEnv("OPENAI_API_KEY", "unused");
  vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "1");
  vi.stubEnv("OPENAI_OUTPUT_USD_PER_MTOK", "1");
  vi.stubEnv("REDUCTO_API_KEY", "synthetic");
  vi.stubEnv("REDUCTO_USD_PER_PAGE", "0.001");
  const userId = crypto.randomUUID();
  await db.insert(user).values({
    id: userId,
    name: "Comprador",
    role: "buyer",
    email: userId + "@example.invalid",
  });
  const [chat] = await db.insert(conversations).values({ userId }).returning();
  const conversation = { id: chat.id, ownerId: userId };
  await registerConversationNeed(conversation, {
    previousTender: "2345-96-LR26",
    changes: [{ dimension: "scope", value: "Solo norte y sur" }],
  });
  return { conversation, viewer: { userId, agent: "kai" as const } };
}
it.each(["12.826,8", "ilegible"])(
  "K3 reconstructs seven mixed pages and preserves manual edits on replay (%s)",
  async (value) => {
    const { conversation, viewer } = await setup();
    const requestId = crypto.randomUUID();
    const post = provider(value);
    const turn = await admitRequest(
      body(requestId, tables.get(value)),
      conversation.id,
      viewer,
    );
    if (turn.duplicate) throw new Error("Unexpected replay");
    const trace = new RunTrace(turn.run.id, "kai", "synthetic");
    const signal = AbortSignal.timeout(10000);
    await attachScans(turn, signal, trace, post);
    const { files } = await context(conversation.id);
    expect(files[0].pages).toHaveLength(7);
    expect(files[0].pages[3]).toContain("750,9");
    const tool = {
      conversation,
      caller: { agent: "kai", subagent: "history-analyst" } as const,
      files,
      signal,
      paid: noPaidCalls,
    };
    const facts = readStatements(files);
    const wrong = facts.map((f) =>
      f.path === "general.contract.durationMonths"
        ? { ...f, citation: { ...f.citation, page: 2 } }
        : f,
    );
    await reconstructTender.run({ facts: wrong }, tool);
    const first = await readConversationTender(conversation);
    expect(first?.data.general?.contract.durationMonths).toMatchObject({
      pending: { role: "requester" },
    });
    await reconstructTender.run({ facts }, tool);
    const current = await readConversationTender(conversation);
    expect(current?.id).toBe(first?.id);
    expect(current?.data.general).toMatchObject({
      name: expect.stringContaining("Las Condes"),
      contract: { durationMonths: 12 },
    });
    expect(current?.data.requirement?.scope).toBe("Solo norte y sur");
    expect(current?.data.sources).toMatchObject({
      "general.name": { page: 2 },
      "items.0.quantity": { page: 4 },
      "general.contract.durationMonths": { page: 7 },
    });
    expect(current?.data.items).toMatchObject([
      { quantity: 750.9, unit: "m lineales" },
      {
        quantity:
          value === "ilegible" ? { pending: { role: "requester" } } : 12826.8,
        unit: "m²",
      },
    ]);
    expect(trace.feesUsd()).toBeCloseTo(0.007);
    await complete(turn.message, {
      text: "Ficha",
      sources: [],
      base: null,
      usage: trace.usage(),
      costUsd: trace.feesUsd(),
    });
    const ficha = await readFicha(conversation.id);
    // C1: the stated total is contrasted with the rows of its unit only.
    expect(ficha?.quantityChecks).toEqual(
      value === "ilegible"
        ? []
        : [
            expect.objectContaining({
              unit: "m²",
              stated: 12800,
              rows: 12826.8,
              difference: 26.8,
              source: expect.objectContaining({ name: "bases.pdf", page: 3 }),
            }),
          ],
    );
    const rows = ficha?.quantityRows;
    expect(rows).toMatchObject([
      { index: 0, quantity: 750.9, unit: "m lineales", source: { page: 4 } },
      { index: 1, quantity: value === "ilegible" ? null : 12826.8, unit: "m²" },
    ]);
    if (!rows) throw new Error("Missing editable quantities");
    const edit = { row: rows[1], quantity: 13000.5 };
    await expect(
      changeQuantity({ ...conversation, ownerId: crypto.randomUUID() }, edit),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      changeQuantity(conversation, { ...edit, row: { ...rows[1], unit: "m" } }),
    ).rejects.toMatchObject({ status: 409 });
    await changeQuantity(conversation, edit);
    await expect(changeQuantity(conversation, edit)).rejects.toMatchObject({
      status: 409,
    });
    await registerConversationNeed(conversation, {
      previousTender: "2345-96-LR26",
      changes: [{ dimension: "scope", value: "Solo norte y sur" }],
    });
    const result = await reconstructTender.run({ facts }, tool);
    if ("rejected" in result) throw new Error(result.rejected);
    expect(result.questions.map((q) => q.dimension)).not.toContain(
      "quantities",
    );
    const revised = await readFicha(conversation.id);
    expect(revised?.data.items).toMatchObject([
      { quantity: 750.9, unit: "m lineales" },
      { quantity: 13000.5, unit: "m²" },
    ]);
    expect(revised?.sources["items.1.quantity"]).toBeUndefined();
    expect(revised?.sources["items.1.description"].page).toBe(4);
    expect(revised?.amountReview?.confirmed).toBe(false);
    const partial = await reconstructTender.run(
      { facts: facts.filter((f) => !f.path.startsWith("items.1.")) },
      tool,
    );
    expect(partial).toHaveProperty("rejected");
    expect((await readFicha(conversation.id))?.data.items).toEqual(
      revised?.data.items,
    );
    if (!revised?.data.items || !current) throw new Error("Missing items");
    const items = revised.data.items.map((item) => ({
      ...item,
      description: "Corregida " + item.id,
    }));
    await writeTenderPart({
      id: current.id,
      ownerId: viewer.userId,
      writer: "user",
      write: { part: "items", value: items },
    });
    expect(
      (
        await admitRequest(
          body(requestId, tables.get(value)),
          conversation.id,
          viewer,
        )
      ).duplicate,
    ).toBe(true);
    expect(post).toHaveBeenCalledTimes(2);
    const next = await admitRequest(
      body(crypto.randomUUID()),
      conversation.id,
      viewer,
    );
    if (next.duplicate) throw new Error("Unexpected replay");
    const failed = new RunTrace(next.run.id, "kai", "synthetic");
    await expect(
      attachScans(
        next,
        signal,
        failed,
        async () => new Response(null, { status: 500 }),
      ),
    ).rejects.toThrow(/incompleta/);
    await fail(next.run.id, {
      usage: failed.usage(),
      costUsd: failed.feesUsd(),
    });
    const thread = await readThread(conversation.id);
    expect(thread.status).toBe("failed");
    expect(thread.files).toHaveLength(1);
    expect(thread.tender?.data.items).toEqual(items);
    expect(
      (await db.select().from(runs).where(eq(runs.id, turn.run.id)))[0].costUsd,
    ).toBeCloseTo(0.007);
  },
);

it.each(["missing key", "demo", "over budget", "aborted"])(
  "sends no bytes when %s",
  async (reason) => {
    const { conversation, viewer } = await setup();
    if (reason === "missing key") vi.stubEnv("REDUCTO_API_KEY", "");
    if (reason === "demo") vi.stubEnv("AGENT_MODE", "demo");
    if (reason === "over budget") vi.stubEnv("REDUCTO_USD_PER_PAGE", "30");
    const turn = await admitRequest(
      body(crypto.randomUUID()),
      conversation.id,
      viewer,
    );
    if (turn.duplicate) throw new Error("Unexpected replay");
    const post = provider("12.826,8");
    const trace = new RunTrace(turn.run.id, "kai", "synthetic");
    await expect(
      attachScans(
        turn,
        reason === "aborted" ? AbortSignal.abort() : AbortSignal.timeout(10000),
        trace,
        post,
      ),
    ).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
    expect(trace.feesUsd()).toBe(0);
  },
);
