import { and, eq, desc, lte, sql, asc, max, gt } from "drizzle-orm";
import { db } from "./db";
import {
  conversations,
  attachments,
  artifacts,
  messages,
  runs,
} from "./schema";
import type {
  Artifact,
  DocumentText,
  Thread,
  Source,
  Draft,
} from "../shared/contracts";
import { Problem } from "./files";
import { turnMemory } from "./memory-store";
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const active = (id: string) =>
  and(eq(runs.conversationId, id), eq(runs.status, "running"));
export function expire(id: string, client: Tx | typeof db = db) {
  return client
    .update(runs)
    .set({ status: "failed", finishedAt: new Date(), errorCode: "timeout" })
    .where(and(active(id), lte(runs.deadline, sql`clock_timestamp()`)));
}
async function lock(tx: Tx, id: string) {
  await tx
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .for("update");
}
async function latest(id: string, client: Tx | typeof db = db) {
  const [row] = await client
    .select()
    .from(artifacts)
    .where(eq(artifacts.conversationId, id))
    .orderBy(desc(artifacts.revision))
    .limit(1);
  return row ?? null;
}
export async function readThread(id: string): Promise<Thread> {
  await expire(id);
  const [status] = await db
    .select({ state: runs.status })
    .from(runs)
    .where(eq(runs.conversationId, id))
    .orderBy(desc(runs.createdAt))
    .limit(1);
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.position));
  const files = await db
    .select({ name: attachments.name, messageId: attachments.messageId })
    .from(attachments)
    .where(eq(attachments.conversationId, id));
  return {
    summary: (
      await db
        .select({ summary: conversations.summary })
        .from(conversations)
        .where(eq(conversations.id, id))
    )[0].summary,
    messages: rows,
    artifact: await latest(id),
    status: status?.state ?? null,
    files,
  };
}
export async function context(id: string) {
  const rows = await db
    .select({
      text: messages.text,
      role: messages.role,
      position: messages.position,
    })
    .from(messages)
    .innerJoin(runs, eq(messages.runId, runs.id))
    .where(and(eq(messages.conversationId, id), eq(runs.status, "completed")))
    .orderBy(desc(messages.position))
    .limit(16);
  const history = rows.reverse();
  const files = await db
    .select()
    .from(attachments)
    .where(eq(attachments.conversationId, id))
    .orderBy(asc(attachments.createdAt));
  const memory = await turnMemory(id, history[0]?.position);
  return { history, files, ...memory };
}
type TurnInput = {
  requestId: string;
  inputHash: string;
  text: string;
  model: string;
  timeoutMs: number;
};
export function admit(id: string, input: TurnInput, files: DocumentText[]) {
  return db.transaction(async (tx) => {
    await lock(tx, id);
    await expire(id, tx);
    const [existing] = await tx
      .select()
      .from(runs)
      .where(
        and(eq(runs.conversationId, id), eq(runs.requestId, input.requestId)),
      );
    if (existing && existing.inputHash !== input.inputHash)
      throw new Problem(409, "La solicitud cambió.");
    if (existing) return { duplicate: true as const, run: existing };
    const [busy] = await tx.select().from(runs).where(active(id));
    if (busy) throw new Problem(409, "Ya hay un turno en curso.");
    return insertTurn(tx, id, input, files);
  });
}
async function insertTurn(
  tx: Tx,
  id: string,
  input: TurnInput,
  files: DocumentText[],
) {
  const { text, timeoutMs, ...data } = input;
  const [run] = await tx
    .insert(runs)
    .values({
      ...data,
      conversationId: id,
      deadline: new Date(Date.now() + timeoutMs),
    })
    .returning();
  const [last] = await tx
    .select({ pos: max(messages.position) })
    .from(messages)
    .where(eq(messages.conversationId, id));
  const position = (last.pos ?? 0) + 1;
  const [message] = await tx
    .insert(messages)
    .values({ conversationId: id, runId: run.id, text, position, role: "user" })
    .returning();
  for (const file of files)
    await tx
      .insert(attachments)
      .values({ ...file, conversationId: id, messageId: message.id });
  await tx
    .update(conversations)
    .set({
      updatedAt: new Date(),
      title: position === 1 ? text.slice(0, 80) : undefined,
    })
    .where(eq(conversations.id, id));
  return {
    duplicate: false as const,
    run,
    message,
    artifact: await latest(id, tx),
  };
}
export async function saveRevision(
  id: string,
  documentId: string,
  revision: number,
  value: Draft,
) {
  return db.transaction(async (tx) => {
    await lock(tx, id);
    const base = await latest(id, tx);
    if (!base || base.documentId !== documentId)
      throw new Problem(404, "Borrador inexistente.");
    if (base.revision !== revision)
      throw new Problem(
        409,
        "La versión cambió. Conservá tu texto antes de recargar.",
      );
    const [updated] = await tx
      .insert(artifacts)
      .values({
        title: value.title,
        body: value.body,
        documentId,
        revision: revision + 1,
        conversationId: id,
        author: "user",
      })
      .returning();
    return updated;
  });
}
type Completion = {
  text: string;
  usage?: unknown;
  sources: Source[];
  draft?: Draft;
  base: Artifact | null;
};
export function complete(
  message: typeof messages.$inferSelect,
  result: Completion,
) {
  const { conversationId, runId } = message;
  return db.transaction(async (tx) => {
    await lock(tx, conversationId);
    const [changed] = await tx
      .update(runs)
      .set({ status: "completed", finishedAt: new Date(), usage: result.usage })
      .where(
        and(
          eq(runs.id, runId),
          active(conversationId),
          gt(runs.deadline, sql`clock_timestamp()`),
        ),
      )
      .returning();
    if (!changed) throw new Problem(409, "Turno vencido.");
    if (result.draft)
      await writeDraft(tx, conversationId, runId, result.draft, result);
    const [reply] = await tx
      .insert(messages)
      .values({
        text: result.text,
        position: message.position + 1,
        role: "assistant",
        conversationId,
        runId,
        sources: result.sources,
      })
      .returning();
    return reply.id;
  });
}
async function writeDraft(
  tx: Tx,
  id: string,
  runId: string,
  draft: Draft,
  result: Completion,
) {
  const current = await latest(id, tx);
  if (current?.revision !== result.base?.revision)
    throw new Problem(409, "El borrador cambió durante el turno.");
  await tx
    .insert(artifacts)
    .values({
      ...draft,
      conversationId: id,
      runId,
      sources: result.sources,
      documentId: current?.documentId ?? crypto.randomUUID(),
      revision: (current?.revision ?? 0) + 1,
      author: "assistant",
    });
}
export function fail(runId: string) {
  return db
    .update(runs)
    .set({ status: "failed", finishedAt: new Date(), errorCode: "interrupted" })
    .where(and(eq(runs.id, runId), eq(runs.status, "running")));
}
