import "dotenv/config";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { auth } from "../src/auth";
import { db } from "../src/server/db";
import { conversations } from "../src/server/schema";
import { admit, complete, readThread } from "../src/server/store";
import { start } from "../src/server/turn";
import { viewerOf, type Viewer } from "../src/server/access";
import { readConversationTender } from "../src/server/tender-store";
import {
  openingMessage,
  referenceTenders,
} from "../src/tenders/reference-tenders";

const [tender] = referenceTenders;
const question = "¿Qué te gustaría modificar en la nueva licitación?";
const objective =
  "Retirar sedimentos y basura de las quebradas antes de las lluvias.";
const bases = "Bases administrativas " + tender.code + ".txt";
const annex = "Anexo 3 " + tender.code + ".txt";

afterEach(() => vi.unstubAllEnvs());
afterAll(() => db.$client.end());

const offlineModes = {
  demo: () => vi.stubEnv("AGENT_MODE", "demo"),
  live: () => {
    vi.stubEnv("AGENT_MODE", "live");
    vi.stubEnv("OPENAI_MODEL", "test-model");
    vi.stubEnv("OPENAI_API_KEY", "not-a-key");
    vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:9");
    vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "1");
    vi.stubEnv("OPENAI_OUTPUT_USD_PER_MTOK", "1");
  },
};

async function buyer() {
  const { headers, response } = await auth.api.signUpEmail({
    returnHeaders: true,
    body: {
      role: "buyer",
      email: crypto.randomUUID() + "@example.invalid",
      name: "Test",
      password: crypto.randomUUID(),
    },
  });
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { viewer: viewerOf(response.user), cookie };
}

async function chat(viewer: Viewer) {
  const [row] = await db
    .insert(conversations)
    .values({ userId: viewer.userId })
    .returning();
  return row.id;
}

const earlierTenderDocuments = (stated: string = tender.code) => [
  {
    name: bases,
    pages: [
      stated + "\nBases administrativas",
      "Objetivo: «" + objective + "».",
    ],
  },
  {
    name: annex,
    pages: [stated + "\nAnexo 3", "Visita a terreno el 05-03-2025."],
  },
];

async function said(
  id: string,
  text: string,
  files: { name: string; pages: string[] }[] = [],
) {
  const turn = await admit(
    id,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text,
      model: "demo",
      timeoutMs: 30000,
    },
    files.map((file) => ({ id: crypto.randomUUID(), ...file })),
  );
  if (turn.duplicate) throw new Error("Unexpected replay");
  await complete(turn.message, {
    text: "Recibido.",
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: turn.artifact,
  });
}

type Opening = { text: string; fromTender?: string };

async function send(
  { viewer, cookie }: Awaited<ReturnType<typeof buyer>>,
  id: string,
  fields: Opening & { requestId: string; files?: File },
) {
  const body = new FormData();
  body.set("requestId", fields.requestId);
  body.set("text", fields.text);
  if (fields.fromTender) body.set("fromTender", fields.fromTender);
  if (fields.files) body.set("files", fields.files);
  const req = new Request("http://localhost/turns", {
    method: "POST",
    body,
    headers: { cookie, "content-length": "1000" },
  });
  const jobs: Promise<void>[] = [];
  const response = await start(req, id, viewer, {
    after: (job) => {
      jobs.push(job());
    },
    publishTrace: async () => {},
  });
  const stream = await response.text();
  await Promise.all(jobs);
  return stream;
}

async function reuse(fields: Opening, files = earlierTenderDocuments()) {
  const account = await buyer();
  if (files.length) await said(await chat(account.viewer), "Carga", files);
  const id = await chat(account.viewer);
  const first = { requestId: crypto.randomUUID(), ...fields };
  const stream = await send(account, id, first);
  return { account, id, first, stream, thread: await readThread(id) };
}

const choose = () => ({
  text: openingMessage(tender),
  fromTender: tender.code,
});

async function expectRecovered({
  account,
  id,
  thread,
}: Awaited<ReturnType<typeof reuse>>) {
  expect(thread.files.map((file) => file.name).toSorted()).toEqual(
    [annex, bases].toSorted(),
  );
  const ficha = thread.tender;
  if (!ficha?.review) throw new Error("Missing editable materials");
  expect(ficha.data.previousTender?.code).toBe(tender.code);
  expect(ficha.data.requirement?.objective).toBe(objective);
  expect(ficha.sources["requirement.objective"]).toMatchObject({
    name: bases,
    page: 2,
  });
  expect(new Set(ficha.review.blocks.map((b) => b.source.name))).toEqual(
    new Set([bases, annex]),
  );
  expect(ficha.review.interview.pending).toEqual([]);
  expect(ficha.data.budget?.available).not.toEqual(expect.any(Number));
  const stored = await readConversationTender({
    id,
    ownerId: account.viewer.userId,
  });
  expect(stored?.status).toBe("draft");
  expect(stored?.data.approvals ?? []).toEqual([]);
  const reply = thread.messages.at(-1)?.text ?? "";
  expect(reply).toMatch(
    /^Recuperé 2 documentos editables de la licitación 2345-96-LR26\./,
  );
  expect(reply).toContain(bases + ", pág. 2");
  expect(reply.endsWith("\n\n" + question)).toBe(true);
  expect(reply.match(/\?/g)).toHaveLength(1);
}

describe.each(["demo", "live"] as const)(
  "a first message in %s mode",
  (mode) => {
    it("opens the chosen tender's editable documents and cited objective, then asks only what changes", async () => {
      offlineModes[mode]();
      const reused = await reuse(choose());
      const { account, id, first, stream, thread } = reused;
      expect(stream).toContain("event: completed");
      await expectRecovered(reused);

      const retry = await send(account, id, first);
      expect(JSON.parse(retry)).toMatchObject({ status: "completed" });
      const after = await readThread(id);
      expect(after.files).toHaveLength(2);
      expect(after.messages).toHaveLength(thread.messages.length);
    });

    it("recovers a prior quebradas case from the wording without an interview", async () => {
      offlineModes[mode]();
      await expectRecovered(
        await reuse({
          text: "Prepara una nueva licitación con base a la anterior de limpieza de quebradas, con anexos editables",
        }),
      );
    });
  },
);

describe("choosing a registered tender in demo mode", () => {
  it.each([
    ["no document left", []],
    [
      "only documents that state another code",
      earlierTenderDocuments("1111-11-LE25"),
    ],
  ])("claims nothing when it finds %s", async (_, files) => {
    offlineModes.demo();
    const { thread } = await reuse(choose(), files);
    expect(thread.tender).toBeNull();
    const reply = thread.messages.at(-1)?.text ?? "";
    expect(reply).toBe(
      "No encontré documentos utilizables de la licitación 2345-96-LR26. Adjunta sus bases y anexos para usarlos como base de la nueva licitación.",
    );
  });

  it("leaves a choice sent beside the buyer's own upload to the guided review", async () => {
    offlineModes.demo();
    const account = await buyer();
    await said(await chat(account.viewer), "Carga", earlierTenderDocuments());
    const id = await chat(account.viewer);
    const upload = new File(
      [tender.code + "\nBases propias\nTramo A | 120 m"],
      "Bases propias.txt",
    );
    await send(account, id, {
      requestId: crypto.randomUUID(),
      ...choose(),
      files: upload,
    });
    const thread = await readThread(id);
    expect(thread.messages.at(-1)?.text).not.toContain(question);
    expect(thread.tender?.review?.interview.pending.length).toBeGreaterThan(0);
  });

  it("leaves a conversation that already started to KAI", async () => {
    offlineModes.demo();
    const account = await buyer();
    await said(await chat(account.viewer), "Carga", earlierTenderDocuments());
    const id = await chat(account.viewer);
    await said(id, "Hola");
    await send(account, id, { requestId: crypto.randomUUID(), ...choose() });
    const reply = (await readThread(id)).messages.at(-1)?.text ?? "";
    expect(reply).not.toContain(question);
    expect(reply).not.toMatch(/^Recuperé/);
  });
});
