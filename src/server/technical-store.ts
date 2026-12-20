import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Conversation } from "../profile/schemas";
import { findQuote } from "../shared/quote";
import { pageKey, type Citation } from "../shared/contracts";
import { Rejected, applyTenderWrite } from "../tenders/rules";
import { text, type TenderDocument } from "../tenders/schema";
import {
  editableClause,
  fillPendingClause,
  reviewClause,
  type Proposal,
  type TechnicalEdit,
  type TechnicalClause,
} from "../tenders/technical-review";
import { db } from "./db";
import { isPending, type Pending } from "../tenders/costing";
import { withTieBreak, type TieBreakEdit } from "../tenders/tie-break";
import {
  acceptProposal,
  proposalOf,
  type ProposalDecision,
} from "../tenders/proposals";
import { rubricCriteria, type RubricEdit } from "../tenders/prepare-bases";
import { user } from "./auth-schema";
import { conversations, runs, tenders, technicalHistory } from "./schema";
import {
  citedPages,
  parseStored,
  technicalChanges,
  type Tx,
} from "./tender-store";

type Current = ReturnType<typeof parseStored>;
type Change = typeof technicalHistory.$inferSelect;
type RecordEntry = Pick<
  Change,
  | "action"
  | "proposal"
  | "clauseId"
  | "revision"
  | "previous"
  | "writer"
  | "createdAt"
>;
type Page = Awaited<ReturnType<typeof citedPages>>[number];
type Reference = { label: string; quote: string; page: number | null };

async function currentDraft(tx: Tx, chat: Conversation) {
  const [row] = await tx
    .select({ tender: tenders })
    .from(tenders)
    .innerJoin(conversations, eq(tenders.conversationId, conversations.id))
    .innerJoin(user, eq(conversations.userId, user.id))
    .where(
      and(
        eq(tenders.conversationId, chat.id),
        eq(tenders.ownerId, chat.ownerId),
        eq(user.id, chat.ownerId),
        eq(user.role, "buyer"),
      ),
    )
    .for("update");
  if (!row) throw new Rejected(404, "Licitación no disponible.");
  if (row.tender.status !== "draft")
    throw new Rejected(409, "La Licitación publicada no se puede editar.");
  return parseStored(row.tender);
}

function verified(
  pages: Map<string, Page>,
  citation?: Citation,
): Reference | null {
  if (!citation) return null;
  const page = pages.get(pageKey(citation));
  if (!page || !findQuote(page.text, citation.quote)) return null;
  return { label: page.name, page: page.page, quote: citation.quote };
}

function requirementSource(
  title: string,
  data: TenderDocument,
  pages: Map<string, Page>,
): Reference | null {
  if (!/\balcance\b/iu.test(title)) return null;
  const scope = text.safeParse(data.requirement?.scope);
  if (!scope.success) return null;
  const source = verified(pages, data.sources?.["requirement.scope"]);
  if (source?.quote === scope.data) return source;
  return { label: "Requerimiento", page: null, quote: scope.data };
}

function reference(
  clause: TechnicalClause,
  data: TenderDocument,
  pages: Map<string, Page>,
): Reference | null {
  const origin = clause.origin;
  switch (origin.kind) {
    case "previous-tender":
      return verified(pages, origin.citation);
    case "regulation":
      return { label: "Norma", page: null, quote: origin.article };
    case "requirement":
      if (origin.stated)
        return {
          label: "Requerimiento",
          page: null,
          quote: origin.stated.text,
        };
      return requirementSource(clause.title, data, pages);
  }
}

async function sources(
  chat: Conversation,
  citations: Citation[],
  clauses: TechnicalClause[],
) {
  const ids = new Set<string>();
  for (const c of clauses)
    if (c.origin.kind === "previous-tender" && c.origin.citation)
      ids.add(c.origin.citation.attachmentId);
  for (const citation of citations) ids.add(citation.attachmentId);
  const files = await citedPages(
    chat.id,
    Array.from(ids).filter((id) => z.uuid().safeParse(id).success),
  );
  return new Map(
    files.map((file) => [
      pageKey({ attachmentId: file.id, page: file.page }),
      file,
    ]),
  );
}

function pending(entries: RecordEntry[]) {
  const last = entries.find((entry) => entry.action !== "edit");
  return last?.action === "propose" ? last.proposal : null;
}

function display(
  clause: TechnicalClause,
  entries: RecordEntry[],
  source: Reference | null,
) {
  const words = text.safeParse(clause.text);
  return {
    id: clause.id,
    title: clause.title,
    wording: words.success ? words.data : null,
    editable: words.success && !clause.refersTo,
    source,
    pending: pending(entries),
    history: entries.map((entry) => ({
      ...entry,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

function historicalClauses(data: TenderDocument) {
  return data.previousTender?.bases?.technical ?? [];
}

export async function technicalView(chat: Conversation) {
  const { current, entries } = await db.transaction(async (tx) => {
    const current = await currentDraft(tx, chat);
    return { current, entries: await technicalChanges(tx, current.id) };
  });
  const { data } = current;
  const technical = data.bases?.technical;
  if (!technical?.length) throw new Rejected(409, "Aún no hay Bases técnicas.");
  const pages = await sources(
    chat,
    Object.values(data.sources ?? {}),
    technical,
  );
  const previous = historicalClauses(data);
  return {
    revision: current.revision,
    clauses: technical.map((c) =>
      display(
        c,
        entries.filter((entry) => entry.clauseId === c.id),
        reference(c, data, pages),
      ),
    ),
    previous: previous.map((c, i) => ({
      title: c.title,
      text: c.text,
      source: verified(
        pages,
        data.sources?.["previousTender.bases.technical." + i + ".text"],
      ),
    })),
  };
}
export type TechnicalView = Awaited<ReturnType<typeof technicalView>>;

type Request =
  | { writer: "user"; edit: TechnicalEdit }
  | {
      writer: "bases-writer";
      edit: Proposal;
      runId: string;
      signal: AbortSignal;
    };

async function checkProposal(
  tx: Tx,
  chat: Conversation,
  request: Extract<Request, { writer: "bases-writer" }>,
  entries: RecordEntry[],
) {
  request.signal.throwIfAborted();
  const [run] = await tx
    .select({ id: runs.id })
    .from(runs)
    .where(and(eq(runs.id, request.runId), eq(runs.conversationId, chat.id)));
  if (!run) throw new Rejected(403, "Turno no disponible.");
  if (pending(entries))
    throw new Rejected(409, "Ya hay una propuesta pendiente.");
  if (
    entries.some(
      (e) => e.action === "reject" && e.proposal === request.edit.text,
    )
  )
    throw new Rejected(409, "La persona ya rechazó esta propuesta.");
}

async function change(
  tx: Tx,
  chat: Conversation,
  current: Current,
  request: Request,
) {
  const edit = request.edit;
  if (current.revision !== edit.baseRevision)
    throw new Rejected(
      409,
      "La versión cambió. Copia tu texto y vuelve a abrir las Bases.",
    );
  const { original } = editableClause(current.data, edit.clauseId);
  const entries = (await technicalChanges(tx, current.id)).filter(
    (e) => e.clauseId === edit.clauseId,
  );
  if (request.writer === "bases-writer") {
    await checkProposal(tx, chat, request, entries);
    return {
      action: "propose" as const,
      proposal: edit.text,
      previous: original,
      data: current.data,
      runId: request.runId,
    };
  }
  const proposal = pending(entries);
  return {
    action: request.edit.decision,
    proposal,
    previous: original,
    data: reviewClause(current.data, request.edit, proposal),
    runId: null,
  };
}

export function recordTechnical(chat: Conversation, request: Request) {
  return db.transaction(async (tx) => {
    const current = await currentDraft(tx, chat);
    const next = await change(tx, chat, current, request);
    const [saved] = await tx
      .update(tenders)
      .set({ data: next.data, updatedAt: new Date() })
      .where(eq(tenders.id, current.id))
      .returning({ revision: tenders.revision });
    await tx.insert(technicalHistory).values({
      ...next,
      writer: request.writer,
      accountId: chat.ownerId,
      tenderId: current.id,
      revision: saved.revision,
      schemaVersion: current.schemaVersion,
      clauseId: request.edit.clauseId,
    });
    if (request.writer === "bases-writer") request.signal.throwIfAborted();
    return saved;
  });
}

export function saveTechnical(chat: Conversation, edit: TechnicalEdit) {
  return recordTechnical(chat, { writer: "user", edit });
}

type UserWrite = {
  baseRevision: number;
  // A decision on a proposal records it; a plain write is an edit.
  decision?: (data: TenderDocument) => {
    action: "accept" | "reject";
    proposal: string;
  };
  // The clause, Criterio or rule the history records.
  key: string;
  previous: (data: TenderDocument) => string;
  apply: (data: TenderDocument) => TenderDocument;
};

// The buyer's writes in Revisión final share one lock, one version check and
// one history row per accepted write. A stale revision changes nothing.
function userWrite(chat: Conversation, write: UserWrite) {
  return db.transaction(async (tx) => {
    const current = await currentDraft(tx, chat);
    if (current.revision !== write.baseRevision)
      throw new Rejected(
        409,
        "La versión cambió. Copia tu texto y vuelve a abrir la revisión.",
      );
    const decided = write.decision?.(current.data);
    const data = write.apply(current.data);
    const [saved] = await tx
      .update(tenders)
      .set({ data, updatedAt: new Date() })
      .where(eq(tenders.id, current.id))
      .returning({ revision: tenders.revision });
    await tx.insert(technicalHistory).values({
      action: decided?.action ?? "edit",
      proposal: decided?.proposal ?? null,
      previous: write.previous(current.data),
      data,
      runId: null,
      writer: "user",
      accountId: chat.ownerId,
      tenderId: current.id,
      revision: saved.revision,
      schemaVersion: current.schemaVersion,
      clauseId: write.key,
    });
    return saved;
  });
}

const wordingOf = (value: string | Pending | undefined) =>
  value === undefined || isPending(value) ? "" : value;

// A pending clause had no wording, so its history keeps an empty previous text.
export const fillClause = (chat: Conversation, fill: Proposal) =>
  userWrite(chat, {
    baseRevision: fill.baseRevision,
    key: fill.clauseId,
    previous: () => "",
    apply: (data) => fillPendingClause(data, fill),
  });

export const saveRubric = (chat: Conversation, edit: RubricEdit) =>
  userWrite(chat, {
    baseRevision: edit.baseRevision,
    key: "c-technical",
    previous: (data) =>
      wordingOf(
        data.criteria?.items.find((item) => item.id === "c-technical")?.formula,
      ),
    apply: (data) =>
      applyTenderWrite({ status: "draft", data }, "user", {
        part: "criteria",
        value: rubricCriteria(data, edit.rubric),
      }),
  });

// Validating, changing or removing the tie-break rule (K13).
export const saveTieBreak = (chat: Conversation, edit: TieBreakEdit) =>
  userWrite(chat, {
    baseRevision: edit.baseRevision,
    key: "criteria.tieBreak",
    previous: (data) => wordingOf(data.criteria?.tieBreak),
    apply: (data) => withTieBreak(data, edit.text),
  });

// K15: the person accepts or rejects one proposal for the revision they read.
// Accepting applies only that correction and reviews again; rejecting keeps
// the document and records the decision so the proposal is not offered again.
export const decideProposal = (chat: Conversation, edit: ProposalDecision) => {
  const now = new Date();
  const proposal = (data: TenderDocument) => {
    const found = proposalOf(data, edit.key, now);
    if (!found)
      throw new Rejected(
        409,
        "La propuesta ya no aplica. Vuelve a abrir la revisión.",
      );
    return found;
  };
  return userWrite(chat, {
    baseRevision: edit.baseRevision,
    key: edit.key,
    previous: (data) => proposal(data).before,
    decision: (data) => ({
      action: edit.decision,
      proposal: proposal(data).after,
    }),
    apply: (data) =>
      edit.decision === "accept" ? acceptProposal(data, edit.key, now) : data,
  });
};
