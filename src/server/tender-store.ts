import { isPending } from "../tenders/costing";
import { proposedTieBreak } from "../tenders/tie-break";
import { guarantees } from "../tenders/obligations";
import { proposalsFor } from "../tenders/proposals";
import { urgentActions } from "../tenders/urgent-actions";
import {
  correctedItems,
  quantityEdit,
  quantityRows,
  quantityChecks,
  preservesQuantities,
  type QuantityEdit,
} from "../tenders/quantities";
import {
  correct,
  project,
  reviewView,
  work,
  type ReviewEdit,
  type Work,
} from "../tenders/repurchase";
import type { Viewer } from "./access";
import {
  availableAmount,
  amountConsent,
  amountEdit,
  interviewBudget,
  updatedBudget,
  withBudget,
  type AmountConsent,
  type AmountEdit,
} from "../tenders/amount";
import { isDeepStrictEqual } from "node:util";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import {
  amountConfirmations,
  attachmentPages,
  attachments,
  conversations,
  messages,
  technicalHistory,
  tenders,
} from "./schema";
import { Problem } from "./files";
import type { Conversation } from "../profile/schemas";
import { pageKey, type Ficha, type Source } from "../shared/contracts";
import type { Writer } from "../shared/writers";
import {
  confirmationIssues,
  confirmedAmounts,
  need as needSchema,
  unconfirmedAmounts,
  retainDecisions,
  withNeed,
  withoutParts,
  type HistoryPart,
  type Need,
} from "../tenders/history";
import {
  applyTenderWrite,
  checkPublish,
  publicTender,
  publishIssues,
  Rejected,
} from "../tenders/rules";
import {
  TENDER_SCHEMA_VERSION,
  tenderDocument,
  type TenderWrite,
  type TenderDocument,
} from "../tenders/schema";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type Owned = { id: string; ownerId: string };

// A malformed id names no row; answer it like a missing one, not as a driver error.
export function knownId(id: string, message: string) {
  if (!z.uuid().safeParse(id).success) throw new Problem(404, message);

  return id;
}

const withConfirmations = z.looseObject({ confirmed: z.array(z.unknown()) });

const quoted = z.object({ quote: z.string() });

function storedNeed(need: unknown) {
  if (need === null) return null;

  const stored = withConfirmations.safeParse(need);

  return needSchema.parse(
    stored.success
      ? {
          ...stored.data,
          confirmed: stored.data.confirmed.filter(
            (entry) => quoted.safeParse(entry).success,
          ),
        }
      : need,
  );
}

export function parseStored(row: typeof tenders.$inferSelect) {
  if (row.schemaVersion !== TENDER_SCHEMA_VERSION)
    throw new Problem(
      409,
      "La licitación usa la versión de formato " + row.schemaVersion + ".",
    );

  return { ...row, data: tenderDocument.parse(row.data) };
}

async function lock(tx: Tx, { id, ownerId }: Owned) {
  const [row] = await tx
    .select()
    .from(tenders)
    .where(
      and(
        eq(tenders.id, knownId(id, "Licitación inexistente.")),
        eq(tenders.ownerId, ownerId),
      ),
    )
    .for("update");

  if (!row) throw new Problem(404, "Licitación inexistente.");

  return parseStored(row);
}

export async function createTender(ownerId: string) {
  const [row] = await db
    .insert(tenders)
    .values({ ownerId, schemaVersion: TENDER_SCHEMA_VERSION })
    .returning();

  return row;
}

async function protectReview(tx: Tx, id: string, writes: TenderWrite[]) {
  if (!writes.some((write) => write.part === "bases")) return;
  const [existing] = await tx
    .select({ id: technicalHistory.id })
    .from(technicalHistory)
    .where(eq(technicalHistory.tenderId, id))
    .limit(1);
  if (existing)
    throw new Rejected(
      409,
      "Usa la revisión por cláusula para conservar los cambios.",
    );
}

export function writeTenderPart(
  input: Owned & { writer: Writer; write: TenderWrite },
) {
  return db.transaction(async (tx) => {
    const current = await lock(tx, input);
    await protectReview(tx, current.id, [input.write]);
    const data = applyTenderWrite(current, input.writer, input.write);
    const [row] = await tx
      .update(tenders)
      .set({ data, updatedAt: new Date() })
      .where(eq(tenders.id, current.id))
      .returning();

    return row;
  });
}

type Current = ReturnType<typeof parseStored>;
async function confirmedAmount(current: Current, client: Tx | typeof db) {
  const [receipt] = await client
    .select({ amount: amountConfirmations.amount })
    .from(amountConfirmations)
    .where(
      and(
        eq(amountConfirmations.tenderId, current.id),
        eq(amountConfirmations.version, current.amountVersion),
        eq(amountConfirmations.confirmedBy, current.ownerId),
      ),
    );
  return receipt?.amount;
}

function checkVersion(current: Current, version: string) {
  if (current.status !== "draft" || current.amountVersion !== version)
    throw new Problem(
      409,
      "La Licitación cambió. Vuelve a abrir la revisión final.",
    );
}
async function reviewDraft(
  tx: Tx,
  viewer: Viewer,
  id: string,
  version: string,
) {
  if (viewer.agent !== "kai")
    throw new Problem(403, "Solo el Comprador puede revisar el monto.");
  const current = await lock(tx, { id, ownerId: viewer.userId });
  checkVersion(current, version);
  return current;
}

export function confirmAmount(
  viewer: Viewer,
  id: string,
  consent: AmountConsent,
) {
  const input = amountConsent.parse(consent);
  return db.transaction(async (tx) => {
    const current = await reviewDraft(tx, viewer, id, input.version);
    if (availableAmount(current.data) !== input.amount)
      throw new Problem(409, "Revisa el monto vigente antes de confirmar.");
    await tx
      .insert(amountConfirmations)
      .values({
        tenderId: id,
        version: input.version,
        confirmedBy: viewer.userId,
        amount: input.amount,
      })
      .onConflictDoNothing();
  });
}

function syncInterview(need: Need): Need {
  const synced = interviewBudget(need);
  if (!synced)
    throw new Rejected(
      422,
      "Indica un presupuesto mayor que cero para la entrevista.",
    );
  return synced;
}

export function changeAmount(viewer: Viewer, id: string, edit: AmountEdit) {
  const input = amountEdit.parse(edit);
  return db.transaction(async (tx) => {
    const current = await reviewDraft(tx, viewer, id, input.version);
    const data = applyTenderWrite(current, "user", {
      part: "budget",
      value: { available: input.amount },
    });
    const prior = storedNeed(current.need);
    const need = prior && syncInterview(withBudget(prior, input.amount));
    await tx
      .update(tenders)
      .set({ data, need, updatedAt: new Date() })
      .where(eq(tenders.id, id));
  });
}

export function publishTender(
  input: Owned & { actor: Writer; version?: string },
) {
  return db.transaction(async (tx) => {
    const current = await lock(tx, input);
    const now = new Date();

    if (input.version !== undefined) checkVersion(current, input.version);
    checkPublish(
      { ...current, confirmedAmount: await confirmedAmount(current, tx) },
      input.actor,
      now,
      unconfirmedAmounts(current.data, storedNeed(current.need)),
    );

    const [row] = await tx
      .update(tenders)
      .set({ status: "published", publishedAt: now, updatedAt: now })
      .where(eq(tenders.id, current.id))
      .returning();

    return row;
  });
}

export async function readPublishedTender(
  id: string,
  client: Tx | typeof db = db,
) {
  const [row] = await client
    .select()
    .from(tenders)
    .where(
      and(
        eq(tenders.id, knownId(id, "Licitación inexistente.")),
        eq(tenders.status, "published"),
      ),
    );

  if (!row?.publishedAt) throw new Problem(404, "Licitación inexistente.");

  return {
    id: row.id,
    publishedAt: row.publishedAt,
    tender: publicTender(parseStored(row).data),
  };
}

const ofConversation = ({ id, ownerId }: Conversation) =>
  and(eq(tenders.conversationId, id), eq(tenders.ownerId, ownerId));

export function registerConversationNeed(
  conversation: Conversation,
  need: Need,
) {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(
            conversations.id,
            knownId(conversation.id, "Conversación no disponible."),
          ),
          eq(conversations.userId, conversation.ownerId),
        ),
      );

    if (!owned) throw new Problem(404, "Conversación no disponible.");

    const said = await tx
      .select({ text: messages.text })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversation.id),
          eq(messages.role, "user"),
        ),
      );
    const unconfirmed = confirmationIssues(
      need,
      said.map((message) => message.text),
    );

    if (unconfirmed.length > 0)
      throw new Rejected(
        422,
        "El comprador no confirmó estos montos en esta conversación.",
        unconfirmed,
      );

    await tx
      .insert(tenders)
      .values({
        ownerId: conversation.ownerId,
        conversationId: conversation.id,
        schemaVersion: TENDER_SCHEMA_VERSION,
        need,
      })
      .onConflictDoNothing({ target: tenders.conversationId });

    const [found] = await tx
      .select({ id: tenders.id })
      .from(tenders)
      .where(ofConversation(conversation));

    if (!found) throw new Problem(404, "Conversación no disponible.");

    const current = await lock(tx, {
      id: found.id,
      ownerId: conversation.ownerId,
    });
    const prior = storedNeed(current.need);
    const registered = syncInterview(retainDecisions(need, prior));
    const rebuilt = withNeed(
      {
        status: current.status,
        need: prior,
        data: current.data,
      },
      registered,
    );
    const data = updatedBudget(rebuilt, prior, registered);
    const [row] = await tx
      .update(tenders)
      .set({ need: registered, data, updatedAt: new Date() })
      .where(eq(tenders.id, current.id))
      .returning();

    return row;
  });
}

export async function readConversationTender(conversation: Conversation) {
  const [row] = await db
    .select()
    .from(tenders)
    .where(ofConversation(conversation));

  if (!row) return null;

  const { id, status, data } = parseStored(row);

  return {
    id,
    status,
    data,
    need: storedNeed(row.need),
  };
}

export function writeConversationTender(
  conversation: Conversation,
  writer: Writer,
  writes: TenderWrite[],
  withheld: readonly HistoryPart[] = [],
  basis?: Need,
  nextWork?: Work,
) {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: tenders.id })
      .from(tenders)
      .where(ofConversation(conversation));

    if (!found)
      throw new Rejected(
        409,
        "KAI todavía no registró la necesidad de esta conversación.",
      );

    const current = await lock(tx, {
      id: found.id,
      ownerId: conversation.ownerId,
    });

    if (basis && !isDeepStrictEqual(storedNeed(current.need), basis))
      throw new Rejected(
        409,
        "La necesidad cambió durante la reconstrucción. Reconstruí de nuevo.",
      );

    await protectReview(tx, current.id, writes);
    const data = writes.reduce(
      (value, write) =>
        applyTenderWrite(
          { status: current.status, data: value },
          writer,
          write,
        ),
      withoutParts(current, writer, withheld),
    );
    checkCorrections(data, basis);
    if (nextWork) return saveWork(tx, current, basis, writer, nextWork, data);
    const [row] = await tx
      .update(tenders)
      .set({ data, updatedAt: new Date() })
      .where(eq(tenders.id, current.id))
      .returning();

    return row;
  });
}

function checkCorrections(data: TenderDocument, basis?: Need) {
  if (basis?.corrections && !preservesQuantities(data, basis))
    throw new Rejected(
      409,
      "La reconstrucción no coincide con las Partidas corregidas. Revisa los archivos. Conservamos el borrador.",
    );
}

export function changeQuantity(
  conversation: Conversation,
  input: QuantityEdit,
) {
  const edit = quantityEdit.parse(input);
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: tenders.id })
      .from(tenders)
      .where(ofConversation(conversation));
    if (!found) throw new Problem(404, "Licitación inexistente.");
    const current = await lock(tx, {
      id: found.id,
      ownerId: conversation.ownerId,
    });
    const need = storedNeed(current.need);
    const row = quantityRows(current.data).find(
      (entry) => entry.index === edit.row.index,
    );
    if (!need || !isDeepStrictEqual(row, edit.row))
      throw new Problem(409, "La Partida cambió. Vuelve a abrir la Ficha.");
    const next = correctedItems(current.data, need, edit);
    const data = applyTenderWrite(current, "user", {
      part: "items",
      value: next.items,
    });
    const saved = applyTenderWrite({ ...current, data }, "user", {
      part: "sources",
      value: next.sources,
    });
    await tx
      .update(tenders)
      .set({ data: saved, need: next.need, updatedAt: new Date() })
      .where(eq(tenders.id, current.id));
  });
}

const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(
    new Date(),
  );

async function saveWork(
  tx: Tx,
  current: ReturnType<typeof parseStored>,
  basis: Need | undefined,
  writer: Writer,
  next: Work,
  data = current.data,
) {
  if (!basis?.work || !["user", "history-analyst"].includes(writer))
    throw new Problem(403, "No puedes modificar estos antecedentes.");
  if (current.status !== "draft")
    throw new Problem(409, "La Licitación publicada no se puede editar.");
  const reviewed = work.parse(next);
  const [row] = await tx
    .update(tenders)
    .set({
      need: { ...withBudget(basis, reviewed.answers.budget), work: reviewed },
      data: tenderDocument.parse(project(data, reviewed, basis)),
      updatedAt: new Date(),
    })
    .where(eq(tenders.id, current.id))
    .returning();
  return row;
}

export function editReview(conversation: Conversation, edit: ReviewEdit) {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: tenders.id })
      .from(tenders)
      .where(ofConversation(conversation));
    if (!found) throw new Problem(404, "Conversación no disponible.");
    const current = await lock(tx, {
      id: found.id,
      ownerId: conversation.ownerId,
    });
    const basis = storedNeed(current.need);
    if (!basis?.work) throw new Problem(404, "No hay entrevista disponible.");
    const next = correct(basis.work, edit, today());
    if (!next)
      throw new Problem(
        409,
        "Revisa la fecha y los tramos. Para incorporar una propuesta, conserva el texto original. Si cambió la versión, vuelve a abrir la Ficha.",
      );
    await saveWork(tx, current, basis, "user", next);
  });
}

export function citedPages(conversationId: string, ids: string[]) {
  if (ids.length === 0) return Promise.resolve([]);

  return db
    .select({
      id: attachments.id,
      name: attachments.name,
      page: attachmentPages.page,
      text: attachmentPages.text,
    })
    .from(attachments)
    .innerJoin(
      attachmentPages,
      eq(attachmentPages.attachmentId, attachments.id),
    )
    .where(
      and(
        eq(attachments.conversationId, conversationId),
        inArray(attachments.id, ids),
      ),
    );
}

// Every change to a technical clause of one Licitación, newest first.
export function technicalChanges(client: Tx | typeof db, tenderId: string) {
  const h = technicalHistory;

  return client
    .select({
      action: h.action,
      proposal: h.proposal,
      clauseId: h.clauseId,
      revision: h.revision,
      previous: h.previous,
      writer: h.writer,
      createdAt: h.createdAt,
    })
    .from(h)
    .where(eq(h.tenderId, tenderId))
    .orderBy(desc(h.revision));
}

async function finalReview(current: Current, need: Need | null) {
  const { data } = current;
  const amount = availableAmount(data);
  const blockers = [
    ...publishIssues(data, new Date()),
    ...unconfirmedAmounts(data, need),
  ];
  const technical = data.criteria?.items.find(
    (item) => item.id === "c-technical",
  );
  const rejected = await db
    .select({
      key: technicalHistory.clauseId,
      after: technicalHistory.proposal,
    })
    .from(technicalHistory)
    .where(
      and(
        eq(technicalHistory.tenderId, current.id),
        eq(technicalHistory.action, "reject"),
      ),
    );
  const proposals = proposalsFor(
    data,
    new Set(rejected.map((entry) => entry.key + "|" + (entry.after ?? ""))),
    new Date(),
  );
  const tieBreak = data.criteria?.tieBreak;
  return {
    proposals,
    guaranteeWarnings: guarantees(data).filter(
      (warning) => !proposals.some((p) => p.finding === warning.description),
    ),
    tieBreak: data.criteria
      ? {
          saved:
            tieBreak === undefined || isPending(tieBreak) ? null : tieBreak,
          proposal: proposedTieBreak(data),
        }
      : undefined,
    rubric:
      technical && isPending(technical.formula)
        ? {
            reason: technical.formula.pending.reason,
            criterionIndex: data.criteria?.items.indexOf(technical),
            sections: (data.technicalOffer ?? []).map(({ id, title }) => ({
              id,
              title,
            })),
          }
        : undefined,
    revision: current.revision,
    version: current.amountVersion,
    amount,
    confirmed: amount === (await confirmedAmount(current, db)),
    blockers: blockers.map((issue) => issue.message),
    blockerDetails: blockers,
    bases: data.bases,
    annexes: data.annexes,
  };
}

function technicalConversation(
  bases: ReturnType<typeof parseStored>["data"]["bases"],
  conversationId: string,
) {
  return bases?.technical.length ? conversationId : undefined;
}

function lastReview({ findings }: TenderDocument) {
  if (!findings) return;
  const blocking = findings.filter((f) => f.severity === "blocking").length;
  return { blocking, warnings: findings.length - blocking };
}

async function fichaSources(conversationId: string, data: TenderDocument) {
  const cited = Object.entries(data.sources ?? {});
  const files = await citedPages(
    conversationId,
    cited.map(([, source]) => source.attachmentId),
  );
  const pages = new Map(
    files.map((file) => [
      pageKey({ attachmentId: file.id, page: file.page }),
      file,
    ]),
  );
  const sources: Record<string, Source> = {};
  const texts: Record<string, string> = {};

  for (const [path, source] of cited) {
    const page = pages.get(pageKey(source));

    if (!page) continue;

    sources[path] = { ...source, name: page.name };
    texts[pageKey(source)] = page.text;
  }

  return { sources, texts, files };
}

function reviewFor(
  need: Need | null,
  data: TenderDocument,
  sources: Ficha["sources"],
) {
  if (!need?.work) return;
  return reviewView(need.work, today(), {
    requirement: data.requirement,
    sources,
  });
}

export async function readFicha(conversationId: string): Promise<Ficha | null> {
  const [row] = await db
    .select({ tender: tenders })
    .from(tenders)
    .innerJoin(
      conversations,
      and(
        eq(conversations.id, tenders.conversationId),
        eq(conversations.userId, tenders.ownerId),
      ),
    )
    .where(eq(tenders.conversationId, conversationId));

  if (!row) return null;

  const current = parseStored(row.tender);
  const { status, data } = current;
  const need = storedNeed(row.tender.need);
  const { sources, texts, files } = await fichaSources(conversationId, data);
  const amountReview = {
    conversationId,
    ...(await finalReview(current, need)),
  };

  return {
    status,
    lastReview: lastReview(data),
    quantityRows: quantityRows(data),
    quantityChecks: quantityChecks(quantityRows(data), files),
    technicalConversation: technicalConversation(data.bases, conversationId),
    data: {
      requirement: data.requirement,
      previousTender: data.previousTender,
      general: data.general,
      items: data.items,
      budget: data.budget,
    },
    sources,
    pages: texts,
    confirmed: confirmedAmounts(data, need),
    review: reviewFor(need, data, sources),
    amountReview,
    actions:
      status === "draft" ? urgentActions(data, amountReview, new Date()) : [],
    technicalChanges: (await technicalChanges(db, current.id)).map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

// The final review of a stored Licitación, for a list that only needs where
// each one stands.
export const storedReview = (row: typeof tenders.$inferSelect) =>
  finalReview(parseStored(row), storedNeed(row.need));

type Preparation =
  | {
      part: "costing";
      value: NonNullable<TenderDocument["costing"]>;
    }
  | { part: "draft"; writes: TenderWrite[] }
  // The Tramo and the Cronograma, which only the budget-estimator writes.
  | { part: "plan"; writes: TenderWrite[] }
  // The Hallazgos of a review the person requested (K17).
  | { part: "findings"; writes: TenderWrite[] };
export function savePreparation(
  conversation: Conversation,
  basis: NonNullable<Awaited<ReturnType<typeof readConversationTender>>>,
  change: Preparation,
  signal: AbortSignal,
) {
  return db.transaction(async (tx) => {
    const current = await lock(tx, {
      id: basis.id,
      ownerId: conversation.ownerId,
    });
    if (
      current.conversationId !== conversation.id ||
      !isDeepStrictEqual(current.data, basis.data) ||
      !isDeepStrictEqual(storedNeed(current.need), basis.need)
    )
      throw new Rejected(409, "El borrador cambió. Vuelve a calcular el APU.");
    const writer =
      change.part === "draft"
        ? "bases-writer"
        : change.part === "findings"
          ? "consistency-reviewer"
          : "budget-estimator";
    const data =
      change.part === "costing"
        ? applyTenderWrite(current, writer, change)
        : change.writes.reduce(
            (data, write) =>
              applyTenderWrite({ status: current.status, data }, writer, write),
            current.data,
          );
    signal.throwIfAborted();
    await tx
      .update(tenders)
      .set({ data, updatedAt: new Date() })
      .where(eq(tenders.id, current.id));
  });
}
