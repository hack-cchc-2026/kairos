import "dotenv/config";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { readTender } from "../src/profile/kai/tender";
import { noPaidCalls } from "../src/profile/schemas";
import { db } from "../src/server/db";
import { admit, complete, readThread } from "../src/server/store";
import type { Viewer } from "../src/server/access";
import { editReview } from "../src/server/tender-store";
import type { Role } from "../src/shared/agents";
import { chat, completeTurn, session } from "./turn-setup";

beforeEach(() => {
  vi.stubEnv("AGENT_MODE", "demo");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db.$client.end());

const request =
  "Prepara una nueva licitación con base a la anterior de limpieza de quebradas, con anexos editables";

async function seed(viewer: Viewer, subject: string) {
  const source = await chat(viewer);
  const files = ["Bases administrativas", "Anexo 3"].map((name) => ({
    id: crypto.randomUUID(),
    name: name + ".txt",
    pages: [
      "2345-96-LR26\n" + subject + "\n" + name,
      "Visita a terreno el 05-03-2025.",
    ],
  }));
  const turn = await admit(
    source,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: subject,
      model: "demo",
      timeoutMs: 30000,
    },
    files,
  );
  if (turn.duplicate) throw new Error("Unexpected replay");
  await complete(turn.message, {
    text: "Recibido.",
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: turn.artifact,
  });
  return source;
}

async function reuse(role: Role, subject = "Quebradas", text = request) {
  const { viewer, cookie } = await session(role);
  const source = await seed(viewer, subject);
  const id = await chat(viewer);
  const body = new FormData();
  body.set("requestId", crypto.randomUUID());
  body.set("text", text);
  const req = new Request("http://localhost/turns", {
    method: "POST",
    body,
    headers: { cookie, "content-length": "1000" },
  });
  await completeTurn(req, id, viewer);
  return { source, id, ownerId: viewer.userId, thread: await readThread(id) };
}

it("keeps a supplier's previous files out of a new Bob conversation", async () => {
  const { thread } = await reuse("supplier");
  expect(thread.files).toHaveLength(0);
  expect(thread.tender).toBeNull();
});

it("opens editable copies in the first KAI reply without asking for a code already in the files", async () => {
  const { id, ownerId, thread, source } = await reuse("buyer");
  expect(thread.files).toHaveLength(2);
  expect(thread.tender?.data.previousTender?.code).toBe("2345-96-LR26");
  expect(thread.messages.at(-1)?.text).toContain("2345-96-LR26");
  const review = thread.tender?.review;
  if (!review) throw new Error("Missing editable sources");
  expect(new Set(review.blocks.map((b) => b.source.name))).toEqual(
    new Set(["Bases administrativas.txt", "Anexo 3.txt"]),
  );
  const index = review.blocks.findIndex(
    (b) => b.source.name === "Anexo 3.txt" && b.source.page === 2,
  );
  expect(index).toBeGreaterThan(0);
  await editReview(
    { id, ownerId },
    {
      revision: review.revision,
      answers: {},
      edits: [{ index, current: "Nueva fecha por confirmar." }],
    },
  );
  const saved = await readThread(id);
  expect(saved.tender?.review?.blocks[index]).toMatchObject({
    current: "Nueva fecha por confirmar.",
    source: { quote: "Visita a terreno el 05-03-2025." },
  });
  expect((await readThread(source)).tender).toBeNull();
});

it("does not start the quebradas interview for a different procurement", async () => {
  const { thread } = await reuse(
    "buyer",
    "Pavimentos",
    "Reutiliza la licitación anterior 2345-96-LR26",
  );
  expect(thread.tender?.review?.blocks.length).toBeGreaterThan(0);
  expect(thread.tender?.review?.interview.pending).toEqual([]);
  expect(thread.messages.at(-1)?.text).not.toMatch(/quebrada|aluvión/i);
});

it("shows KAI the buyer’s changes without repeating the entire archive in readTender", async () => {
  const { id, ownerId, thread } = await reuse("buyer");
  const review = thread.tender?.review;
  if (!review) throw new Error("Missing editable sources");
  const conversation = { id, ownerId };
  await editReview(conversation, {
    revision: review.revision,
    answers: { objective: "Mantener el cauce despejado" },
    edits: [{ index: 1, current: "Limpieza preventiva" }],
  });
  const read = await readTender.run(
    {},
    {
      conversation,
      caller: { agent: "kai", subagent: null },
      paid: noPaidCalls,
      files: [],
      signal: AbortSignal.timeout(10000),
    },
  );
  expect(read.tender?.need?.work?.blocks).toMatchObject([
    { current: "Limpieza preventiva" },
  ]);
  expect(read.tender?.need?.work?.answers.objective).toBe(
    "Mantener el cauce despejado",
  );
  expect((await readThread(id)).tender?.review?.blocks).toHaveLength(
    review.blocks.length,
  );
});

it("finishes the turn when a previous service description exceeds the citation limit", async () => {
  const description = "Limpieza y retiro de material de las quebradas. "
    .repeat(13)
    .trim();
  const subject = "Quebradas. Descripción del servicio: «" + description + "».";
  const { thread } = await reuse("buyer", subject);
  expect(thread.status).toBe("completed");
  const lines = thread.tender?.review?.blocks.map((b) => b.current);
  expect(lines?.join("").replaceAll(" ", "")).toContain(
    description.replaceAll(" ", ""),
  );
});
