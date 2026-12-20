import { eq } from "drizzle-orm";
import { afterAll, beforeAll, it, expect } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { technicalHistory, tenders } from "../src/server/schema";
import {
  fillClause,
  technicalView,
  saveTechnical,
} from "../src/server/technical-store";
import { prepareBases } from "../src/profile/kai/prepare-bases";
import { demoTender } from "../src/tenders/demo";
import { pendingFor } from "../src/tenders/schema";
import {
  readConversationTender,
  writeConversationTender,
  writeTenderPart,
} from "../src/server/tender-store";
import { proposeClause, technicalDemo } from "../src/profile/kai/technical";
import { noPaidCalls } from "../src/profile/schemas";
import { seedTechnical } from "./technical-setup";
import { scope, correction, extension, disposal } from "./technical-fixture";
const ownerId = crypto.randomUUID();
beforeAll(async () => {
  await db.insert(user).values({
    id: ownerId,
    email: ownerId + "@example.invalid",
    role: "buyer",
    name: "Analista",
  });
});
afterAll(() => db.$client.end());
const input = {
  clauseId: "t1",
  text: scope + correction,
  decision: "edit",
  baseRevision: 0,
} as const;

it("adds administrative Bases after a technical edit without touching the review", async () => {
  const { conversation } = await seedTechnical(ownerId);
  await saveTechnical(conversation, input);
  await writeConversationTender(conversation, "user", [
    { part: "items", value: demoTender.items },
  ]);
  const before = await technicalView(conversation);
  const signal = AbortSignal.timeout(5000);
  await prepareBases(conversation, signal);
  const saved = await readConversationTender(conversation);
  expect(saved?.data.bases?.administrative.length).toBeGreaterThan(0);
  const after = await technicalView(conversation);
  expect(after.clauses).toEqual(before.clauses);
  expect(after.clauses[0].wording).toBe(input.text);
  await prepareBases(conversation, signal);
  expect((await technicalView(conversation)).revision).toBe(after.revision);
});

it("rejects stale saves, a different owner, a wrong caller, and closed records", async () => {
  const { conversation, row, runId } = await seedTechnical(ownerId);
  const other = { ...conversation, ownerId: "other" };
  await expect(technicalView(other)).rejects.toMatchObject({ status: 404 });
  await expect(saveTechnical(other, input)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    proposeClause.run(
      { baseRevision: 0, clauseId: "t1", text: extension },
      {
        caller: { agent: "kai", subagent: null },
        conversation,
        runId,
        files: [],
        signal: AbortSignal.timeout(5000),
        paid: noPaidCalls,
      },
    ),
  ).rejects.toMatchObject({ status: 403 });
  const closed = await seedTechnical(ownerId, true);
  await expect(saveTechnical(closed.conversation, input)).rejects.toMatchObject(
    { status: 409 },
  );
  const outcomes = await Promise.allSettled([
    saveTechnical(conversation, input),
    saveTechnical(conversation, { ...input, text: "Otra corrección" }),
  ]);
  expect(outcomes.map((o) => o.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  await expect(saveTechnical(conversation, input)).rejects.toMatchObject({
    status: 409,
  });
  const write = { part: "bases", value: row.data.bases } as const;
  if (!write.value) throw new Error("Missing fixture");
  const replacement = { part: write.part, value: write.value };
  await expect(
    writeConversationTender(conversation, "bases-writer", [replacement]),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    writeTenderPart({
      id: row.id,
      ownerId,
      writer: "user",
      write: replacement,
    }),
  ).rejects.toMatchObject({ status: 409 });
});
it("retains the original and immutable snapshots through a rejection and a second proposal", async () => {
  const { conversation, row, runId } = await seedTechnical(ownerId);
  const ctx = {
    caller: { agent: "kai", subagent: "bases-writer" },
    conversation,
    runId,
    files: [],
    signal: AbortSignal.timeout(10000),
    paid: noPaidCalls,
  } as const;
  const propose = (baseRevision: number, clauseId: string, text: string) =>
    proposeClause.run({ baseRevision, clauseId, text }, { ...ctx, files: [] });
  expect(await propose(0, "t1", extension)).toEqual({ proposed: "t1" });
  await saveTechnical(conversation, {
    ...input,
    baseRevision: 1,
    decision: "reject",
  });
  expect(await propose(2, "t1", extension)).toHaveProperty("rejected");
  expect(await propose(2, "t2", "Nuevo retiro")).toEqual({ proposed: "t2" });
  await saveTechnical(conversation, {
    clauseId: "t2",
    text: disposal,
    decision: "accept",
    baseRevision: 3,
  });
  const [current] = await db
    .select()
    .from(tenders)
    .where(eq(tenders.id, row.id));
  expect(current.data.bases?.technical.map((c) => c.text)).toEqual([
    scope + correction,
    "Nuevo retiro",
    "Registrar el retiro.",
  ]);
  const rows = await db
    .select()
    .from(technicalHistory)
    .where(eq(technicalHistory.tenderId, row.id))
    .orderBy(technicalHistory.revision);
  expect(rows.map((r) => [r.revision, r.writer, r.runId, r.accountId])).toEqual(
    [
      [1, "bases-writer", runId, ownerId],
      [2, "user", null, ownerId],
      [3, "bases-writer", runId, ownerId],
      [4, "user", null, ownerId],
    ],
  );
  expect(rows[0].data).toEqual(row.data);
  await expect(
    db.delete(technicalHistory).where(eq(technicalHistory.tenderId, row.id)),
  ).rejects.toThrow();
  await expect(
    db
      .update(technicalHistory)
      .set({ writer: "user" })
      .where(eq(technicalHistory.tenderId, row.id)),
  ).rejects.toThrow();
});

it("does not display another conversation's page or an unverified quote", async () => {
  const first = await seedTechnical(ownerId);
  const other = await seedTechnical(ownerId);
  const view = await technicalView(first.conversation);
  expect(view.clauses[0].source).toEqual({
    label: "Requerimiento",
    page: null,
    quote: scope,
  });
  expect(view.clauses[1].source).toEqual({
    label: "Anterior.pdf",
    page: 2,
    quote: disposal,
  });
  expect(view.previous[0].source?.quote).toBe(extension);
  expect(view.clauses[2].source).toBeNull();
  const data = first.row.data;
  const citation = data.sources?.["previousTender.bases.technical.0.text"];
  if (!citation) throw new Error("Missing citation");
  await db
    .update(tenders)
    .set({
      data: {
        ...data,
        bases: other.row.data.bases,
        sources: {
          "previousTender.bases.technical.0.text": {
            ...citation,
            quote: "Sin respaldo",
          },
        },
      },
    })
    .where(eq(tenders.id, first.row.id));
  const changed = await technicalView(first.conversation);
  expect(changed.clauses[1].source).toBeNull();
  expect(changed.previous[0].source).toBeNull();
  await expect(saveTechnical(first.conversation, input)).rejects.toMatchObject({
    status: 409,
  });
});

it("keeps observations open across edits and refuses proposals from unrelated runs", async () => {
  const { conversation, runId } = await seedTechnical(ownerId);
  const other = await seedTechnical(ownerId);
  const ctx = {
    caller: { agent: "kai", subagent: "bases-writer" } as const,
    conversation,
    runId,
    files: [],
    signal: AbortSignal.timeout(10000),
    paid: noPaidCalls,
  };
  const proposal = { baseRevision: 0, clauseId: "t1", text: extension };
  await expect(
    proposeClause.run(proposal, { ...ctx, runId: other.runId }),
  ).rejects.toMatchObject({ status: 403 });
  expect(await proposeClause.run(proposal, ctx)).toEqual({ proposed: "t1" });
  expect(
    await proposeClause.run({ ...proposal, baseRevision: 1 }, ctx),
  ).toHaveProperty("rejected");
  await saveTechnical(conversation, {
    ...input,
    baseRevision: 1,
    clauseId: "t2",
    text: "Texto nuevo.",
  });
  const current = await technicalView(conversation);
  expect(current.clauses[0].pending).toBe(extension);
  expect(current.clauses[0].wording).toBe(scope);
  expect(current.clauses[1].wording).toBe("Texto nuevo.");
  expect(current.clauses[1].source?.quote).toBe(disposal);
});

it("denies supplier-owned fixtures even when conversation and tender owners match", async () => {
  const id = crypto.randomUUID();
  await db.insert(user).values({
    id,
    email: id + "@example.invalid",
    role: "supplier",
    name: "Proveedor",
  });
  const { conversation } = await seedTechnical(id);
  await expect(technicalView(conversation)).rejects.toMatchObject({
    status: 404,
  });
  await expect(saveTechnical(conversation, input)).rejects.toMatchObject({
    status: 404,
  });
});

it("keeps a cited requirement page when it exists and refuses empty technical lists", async () => {
  const { conversation, row } = await seedTechnical(ownerId);
  if (!row.data.bases) throw new Error("Missing fixture");
  const cited = row.data.sources?.["previousTender.bases.technical.0.text"];
  if (!cited) throw new Error("Missing citation");
  await db
    .update(tenders)
    .set({
      data: {
        ...row.data,
        requirement: {
          objective: "Servicio",
          scope: extension,
          exclusions: [],
        },
        sources: { "requirement.scope": cited },
      },
    })
    .where(eq(tenders.id, row.id));
  expect((await technicalView(conversation)).clauses[0].source).toEqual({
    label: "Anterior.pdf",
    page: 1,
    quote: extension,
  });
  await db.update(tenders).set({ data: {} }).where(eq(tenders.id, row.id));
  await expect(technicalView(conversation)).rejects.toMatchObject({
    status: 409,
  });
});

it("runs the deterministic K11 prompt without reviving a rejected expansion", async () => {
  const { conversation, runId } = await seedTechnical(ownerId);
  const ask = (text: string) =>
    technicalDemo(
      {
        conversationId: conversation.id,
        ownerId,
        runId,
        text,
        history: [],
        files: [],
        artifact: null,
      },
      AbortSignal.timeout(10000),
      () => {},
    );
  const expand = "Actualizar Bases técnicas t1: " + extension;
  expect((await ask(expand))?.text).toContain("Propuesta guardada");
  await saveTechnical(conversation, {
    ...input,
    decision: "reject",
    baseRevision: 1,
  });
  expect((await ask(expand))?.text).toContain("rechazó");
  expect(
    (await ask("Actualizar Bases técnicas t2: Otro texto."))?.text,
  ).toContain("Propuesta guardada");
  const result = await technicalView(conversation);
  expect(result.revision).toBe(3);
  expect(result.clauses[0].pending).toBeNull();
  expect(result.clauses[0].wording).toBe(input.text);
  expect(result.clauses[1].pending).toBe("Otro texto.");
});

it("lets only the owner fill a pending clause of the current version and records it", async () => {
  const { conversation, row } = await seedTechnical(ownerId);
  const [stored] = await db
    .select()
    .from(tenders)
    .where(eq(tenders.id, row.id));
  const bases = stored.data.bases;
  if (!bases) throw new Error("Missing Bases");
  const [updated] = await db
    .update(tenders)
    .set({
      data: {
        ...stored.data,
        bases: {
          ...bases,
          administrative: [
            {
              id: "a1",
              title: "Multas",
              text: pendingFor("legal", "Fijar las multas y su tope."),
              origin: { kind: "regulation", article: "art. 136" },
            },
          ],
        },
      },
    })
    .where(eq(tenders.id, row.id))
    .returning({ revision: tenders.revision });
  const fill = {
    clauseId: "a1",
    baseRevision: updated.revision,
    text: "Multa de 1 UTM por día de atraso, con tope del 10% del contrato.",
  };
  await expect(
    fillClause({ ...conversation, ownerId: "other" }, fill),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    fillClause(conversation, { ...fill, baseRevision: updated.revision - 1 }),
  ).rejects.toMatchObject({ status: 409 });
  const saved = await fillClause(conversation, fill);
  await expect(fillClause(conversation, fill)).rejects.toMatchObject({
    status: 409,
  });
  const [after] = await db.select().from(tenders).where(eq(tenders.id, row.id));
  expect(after.data.bases?.administrative[0].text).toBe(fill.text);
  const entries = await db
    .select()
    .from(technicalHistory)
    .where(eq(technicalHistory.tenderId, row.id));
  expect(entries).toEqual([
    expect.objectContaining({
      clauseId: "a1",
      action: "edit",
      previous: "",
      writer: "user",
      revision: saved.revision,
    }),
  ]);
});
