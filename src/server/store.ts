import {
  and,
  eq,
  desc,
  lte,
  sql,
  asc,
  max,
  gt,
  sum,
  exists,
  isNull,
  isNotNull,
} from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import {
  conversations,
  attachments,
  attachmentPages,
  tenders,
  artifacts,
  messages,
  offers,
  publishedDocuments,
  runs,
} from "./schema";
import type {
  Artifact,
  DocumentText,
  Thread,
  Source,
  Draft,
} from "../shared/contracts";
import { Problem, recentCitations } from "./files";
import { turnMemory } from "./memory-store";
import { isAmount, wholeCode } from "../tenders/history";
import { readFicha } from "./tender-store";
import { pdfSources, uniquePriorCaseCopies } from "./prior-materials";
import type { PriorRequest } from "../tenders/prior-case";
import type { Usage } from "./live";
import { bodyFromText, plainText, univerBody } from "../shared/univer";
import { ownedOffer } from "./working-copy-store";
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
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
const ARTIFACT_SCHEMA_VERSION = 2;
function artifactOf(row: typeof artifacts.$inferSelect): Artifact {
  const { documentId, revision, author, title } = row;
  const document =
    row.schemaVersion === 1
      ? bodyFromText(row.body)
      : univerBody.parse(row.document);
  const createdAt = row.createdAt.toISOString();
  return { documentId, revision, author, createdAt, title, document };
}
const stored = ({ title, document }: Draft) => ({
  title,
  body: plainText(document),
  schemaVersion: ARTIFACT_SCHEMA_VERSION,
  document,
});
async function latest(id: string, client: Tx | typeof db = db) {
  const [row] = await client
    .select()
    .from(artifacts)
    .where(eq(artifacts.conversationId, id))
    .orderBy(desc(artifacts.revision))
    .limit(1);
  return row ? artifactOf(row) : null;
}
const registeredCode = z.string().regex(wholeCode);
function historicalAmounts(tender: Thread["tender"]) {
  if (!tender) return;
  const confirmed = new Set(tender.confirmed);
  const paths = Object.keys(tender.sources).filter(isAmount);
  return {
    total: paths.length,
    remaining: paths.filter((path) => !confirmed.has(path)).length,
  };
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
    .select({
      id: messages.id,
      role: messages.role,
      text: messages.text,
      sources: messages.sources,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.position));
  const files = await db
    .select({
      id: attachments.id,
      name: attachments.name,
      processing: sql<boolean>`${runs.status} = 'running'`,
      processed: sql<boolean>`exists (select 1 from ${attachmentPages} where ${attachmentPages.attachmentId} = ${attachments.id})`,
      messageId: attachments.messageId,
      conversationId: attachments.conversationId,
      originalId: sql<
        string | null
      >`case when ${attachments.originalSha256} is not null then ${attachments.id} end`,
      publishedTitle: publishedDocuments.title,
      publishedSection: publishedDocuments.section,
    })
    .from(attachments)
    .innerJoin(messages, eq(attachments.messageId, messages.id))
    .innerJoin(runs, eq(messages.runId, runs.id))
    .innerJoin(conversations, eq(conversations.id, attachments.conversationId))
    .leftJoin(offers, ownedOffer)
    .leftJoin(
      publishedDocuments,
      and(
        eq(publishedDocuments.attachmentId, attachments.id),
        isNotNull(offers.id),
      ),
    )
    .where(eq(attachments.conversationId, id));
  const [{ title, summary, needRegistered, previousTender }] = await db
    .select({
      title: conversations.title,
      summary: conversations.summary,
      needRegistered: sql<boolean>`${tenders.need} is not null`,
      previousTender: sql<string | null>`${tenders.need} ->> 'previousTender'`,
    })
    .from(conversations)
    .leftJoin(
      tenders,
      and(
        eq(tenders.conversationId, conversations.id),
        eq(tenders.ownerId, conversations.userId),
      ),
    )
    .where(eq(conversations.id, id));
  const tender = await readFicha(id);
  const sources = await pdfSources(id);
  return {
    title,
    summary,
    needRegistered,
    previousTenderCode: registeredCode.safeParse(previousTender).data,
    historicalAmounts: historicalAmounts(tender),
    messages: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
    artifact: await latest(id),
    status: status?.state ?? null,
    files: files.map(({ id: localId, ...file }) => ({
      ...file,
      pdfSource: sources.get(localId),
    })),
    tender,
  };
}
export type SavedReply = {
  conversationId: string;
  ownerId: string;
  messageId: string;
};
export type ReplyClaim =
  | { state: "claimed"; text: string }
  | { state: "replay" }
  | { state: "missing" };
export async function claimReply(reply: SavedReply): Promise<ReplyClaim> {
  const owned = and(
    eq(messages.id, reply.messageId),
    eq(messages.conversationId, reply.conversationId),
    eq(messages.role, "assistant"),
    exists(
      db
        .select({ id: conversations.id })
        .from(conversations)
        .where(
          and(
            eq(conversations.id, reply.conversationId),
            eq(conversations.userId, reply.ownerId),
          ),
        ),
    ),
  );
  const [claimed] = await db
    .update(messages)
    .set({ speechClaimedAt: sql`now()` })
    .where(and(owned, isNull(messages.speechClaimedAt)))
    .returning({ text: messages.text });
  if (claimed) return { state: "claimed", text: claimed.text };
  const [found] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(owned);
  return found ? { state: "replay" } : { state: "missing" };
}
export async function context(id: string) {
  const rows = await db
    .select({
      text: messages.text,
      role: messages.role,
      sources: messages.sources,
      position: messages.position,
    })
    .from(messages)
    .innerJoin(runs, eq(messages.runId, runs.id))
    .where(and(eq(messages.conversationId, id), eq(runs.status, "completed")))
    .orderBy(desc(messages.position))
    .limit(16);
  const history = rows
    .map(({ text, role, position }) => ({ text, role, position }))
    .reverse();
  const pages = await db
    .select({
      id: attachments.id,
      name: attachments.name,
      text: attachmentPages.text,
    })
    .from(attachments)
    .innerJoin(
      attachmentPages,
      eq(attachmentPages.attachmentId, attachments.id),
    )
    .where(eq(attachments.conversationId, id))
    .orderBy(
      asc(attachments.createdAt),
      asc(attachments.id),
      asc(attachmentPages.page),
    );
  const files = new Map<string, DocumentText>();
  for (const { id, name, text } of pages) {
    const file = files.get(id) ?? { id, name, pages: [] };
    file.pages.push(text);
    files.set(id, file);
  }
  const memory = await turnMemory(id, history[0]?.position);
  const visible = [...files.values()];
  return {
    history,
    files: visible,
    recentCitations: recentCitations(rows, visible),
    ...memory,
  };
}
type TurnInput = {
  requestId: string;
  inputHash: string;
  text: string;
  model: string;
  timeoutMs: number;
};
export function admit(
  id: string,
  input: TurnInput,
  files: DocumentText[],
  prior?: PriorRequest,
) {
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
    const recovered = await uniquePriorCaseCopies(tx, id, prior);
    const turn = await insertTurn(tx, id, input, [...files, ...recovered]);
    return { ...turn, recovered: recovered.length > 0 };
  });
}
async function insertTurn(
  tx: Tx,
  id: string,
  input: TurnInput,
  files: StoredFile[],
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
  await insertFiles(tx, message, files);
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
        ...stored(value),
        documentId,
        revision: revision + 1,
        conversationId: id,
        author: "user",
      })
      .returning();
    return artifactOf(updated);
  });
}
// Tokens and cost of a turn, saved whether it completes or fails.
export type Spent = { usage: Usage; costUsd: number };
type Completion = Spent & {
  text: string;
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
      .set({
        status: "completed",
        finishedAt: new Date(),
        usage: result.usage,
        costUsd: result.costUsd,
      })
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
function assertUnchanged(current: Artifact | null, base: Artifact | null) {
  if (current?.revision !== base?.revision)
    throw new Problem(409, "El borrador cambió durante el turno.");
}
const nextRevision = (current: Artifact | null) => ({
  documentId: current?.documentId ?? crypto.randomUUID(),
  revision: (current?.revision ?? 0) + 1,
});
async function writeDraft(
  tx: Tx,
  id: string,
  runId: string,
  draft: Draft,
  result: Completion,
) {
  const current = await latest(id, tx);
  assertUnchanged(current, result.base);
  await tx.insert(artifacts).values({
    ...stored(draft),
    conversationId: id,
    runId,
    sources: result.sources,
    ...nextRevision(current),
    author: "assistant",
  });
}
export async function fail(
  runId: string,
  spent: Spent,
  code?: import("./files").AttachmentError,
) {
  await db
    .update(runs)
    .set({
      status: "failed",
      finishedAt: new Date(),
      errorCode: code ?? "interrupted",
    })
    .where(and(eq(runs.id, runId), eq(runs.status, "running")));
  // A timed-out run is already failed but its tokens still count against the cap.
  await db.update(runs).set(spent).where(eq(runs.id, runId));
}
export async function spentUsd() {
  const [row] = await db.select({ total: sum(runs.costUsd) }).from(runs);
  return Number(row.total ?? 0);
}

export async function originalRecord(
  conversationId: string,
  attachmentId: string,
) {
  const [file] = await db
    .select({ name: attachments.name, digest: attachments.originalSha256 })
    .from(attachments)
    .where(
      and(
        eq(attachments.conversationId, conversationId),
        eq(attachments.id, attachmentId),
      ),
    );
  if (!file?.digest) throw new Problem(404, "Original no disponible.");
  return { name: file.name, digest: file.digest };
}

type StoredFile = DocumentText & {
  originalSha256?: string;
  sourceAttachmentId?: string;
};
async function insertFiles(
  tx: Tx,
  message: typeof messages.$inferSelect,
  files: StoredFile[],
  pagesOnly = false,
) {
  for (const {
    id: attachmentId,
    name,
    pages,
    originalSha256,
    sourceAttachmentId,
  } of files) {
    if (!pagesOnly)
      await tx.insert(attachments).values({
        originalSha256,
        sourceAttachmentId,
        id: attachmentId,
        name,
        conversationId: message.conversationId,
        messageId: message.id,
      });
    if (!pages.length) continue;
    await tx
      .insert(attachmentPages)
      .values(pages.map((text, i) => ({ attachmentId, page: i + 1, text })));
  }
}

export function saveScans(
  message: typeof messages.$inferSelect,
  files: StoredFile[],
  pagesOnly = false,
) {
  return db.transaction(async (tx) => {
    await lock(tx, message.conversationId);
    const [running] = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(
        and(
          eq(runs.id, message.runId),
          active(message.conversationId),
          gt(runs.deadline, sql`clock_timestamp()`),
        ),
      )
      .for("update");
    if (!running) throw new Problem(409, "Turno vencido.");
    await insertFiles(tx, message, files, pagesOnly);
  });
}

export function reserveScan(runId: string, fee: number, cap: number) {
  return db.transaction(async (tx) => {
    // Serialize scan reservations across conversations, including uncertain charges.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('reducto'))`);
    const [row] = await tx.select({ total: sum(runs.costUsd) }).from(runs);
    const remaining = cap - Number(row.total ?? 0);
    if (fee >= remaining)
      throw new Problem(
        429,
        "El PDF supera el saldo disponible.",
        "OCR_BUDGET",
      );
    const [reserved] = await tx
      .update(runs)
      .set({ costUsd: fee })
      .where(
        and(
          eq(runs.id, runId),
          eq(runs.status, "running"),
          eq(runs.costUsd, 0),
          gt(runs.deadline, sql`clock_timestamp()`),
        ),
      )
      .returning({ id: runs.id });
    if (!reserved) throw new Problem(409, "Turno vencido o ya procesado.");
    return remaining;
  });
}
