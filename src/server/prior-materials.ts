import {
  and,
  asc,
  eq,
  isNotNull,
  lt,
  ne,
  notExists,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { db } from "./db";
import {
  attachmentPages,
  attachments,
  conversations,
  messages,
} from "./schema";
import type { Tx } from "./store";
import {
  isPdfName,
  type DocumentText,
  type PdfSource,
} from "../shared/contracts";
import { identityOf } from "../tenders/history";
import type { PriorRequest } from "../tenders/prior-case";

const demoPdfStamp = /DOCUMENTO\s+SINT.TICO\s+DE\s+PRUEBA/i;

export type PriorCopy = DocumentText & { sourceAttachmentId: string };
export const sourceAttachmentId = sql<string>`coalesce(${attachments.sourceAttachmentId}, ${attachments.id})`;

type File = PriorCopy & { hits: boolean[] };
type Case = { code: string; files: File[] };

const pageWhere = (condition: SQL) =>
  sql<boolean>`exists (select 1 from ${attachmentPages} inner join ${attachments} on ${attachments.id} = ${attachmentPages.attachmentId} where ${attachments.conversationId} = ${conversations.id} and ${condition})`;

function wordTests(request: PriorRequest): SQL[] {
  switch (request.by) {
    case "code":
      return [];
    case "subject":
      return request.terms.map(
        (term) =>
          sql`${attachmentPages.search} @@ plainto_tsquery('spanish', ${term})`,
      );
  }
}

function mentions(request: PriorRequest): SQL {
  switch (request.by) {
    case "code":
      return pageWhere(
        sql`strpos(upper(${attachmentPages.text}), ${request.code}) > 0`,
      );
    case "subject":
      return sql.join(wordTests(request).map(pageWhere), sql` and `);
  }
}

async function freshBuyerConversation(tx: Tx, conversationId: string) {
  const [current] = await tx
    .select({ ownerId: conversations.userId, at: conversations.createdAt })
    .from(conversations)
    .innerJoin(user, eq(user.id, conversations.userId))
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(user.role, "buyer"),
        notExists(
          tx
            .select({ id: messages.id })
            .from(messages)
            .where(eq(messages.conversationId, conversationId)),
        ),
      ),
    );
  return current;
}

async function candidatePages(
  tx: Tx,
  conversationId: string,
  request: PriorRequest,
) {
  const current = await freshBuyerConversation(tx, conversationId);
  if (!current) return [];
  return tx
    .select({
      conversation: attachments.conversationId,
      file: attachments.id,
      source: sourceAttachmentId,
      name: attachments.name,
      text: attachmentPages.text,
      hits: sql<
        boolean[]
      >`array[${sql.join(wordTests(request), sql`, `)}]::boolean[]`,
    })
    .from(attachmentPages)
    .innerJoin(attachments, eq(attachments.id, attachmentPages.attachmentId))
    .innerJoin(conversations, eq(conversations.id, attachments.conversationId))
    .where(
      and(
        eq(conversations.userId, current.ownerId),
        ne(conversations.id, conversationId),
        lt(conversations.createdAt, current.at),
        mentions(request),
      ),
    )
    .orderBy(
      asc(conversations.createdAt),
      asc(conversations.id),
      asc(attachments.createdAt),
      asc(attachments.id),
      asc(attachmentPages.page),
    );
}

type Page = Awaited<ReturnType<typeof candidatePages>>[number];

function filesByConversation(pages: Page[]) {
  const conversationFiles = new Map<string, Map<string, File>>();
  for (const { conversation, file: id, source, name, text, hits } of pages) {
    const files =
      conversationFiles.get(conversation) ?? new Map<string, File>();
    const file = files.get(id) ?? {
      id: crypto.randomUUID(),
      name,
      pages: [],
      sourceAttachmentId: source,
      hits: hits.map(() => false),
    };
    file.pages.push(text);
    file.hits = file.hits.map((hit, index) => hit || hits[index]);
    files.set(id, file);
    conversationFiles.set(conversation, files);
  }
  return [...conversationFiles.values()].map((files) => [...files.values()]);
}

const fileKey = (file: File) => JSON.stringify([file.name, file.pages]);

const stamped = (file: File) =>
  file.pages.some((page) => demoPdfStamp.test(page));

function caseCode(file: File, request: PriorRequest) {
  const { codes, unreadable } = identityOf(file);
  const declared = !unreadable && codes.length === 1 ? codes[0] : undefined;
  return request.by === "subject" || declared === request.code
    ? declared
    : undefined;
}

const namesEveryWord = (files: File[]) =>
  files[0].hits.every((_, index) => files.some((file) => file.hits[index]));

function casesIn(files: File[], request: PriorRequest): Case[] {
  const cases = new Map<string, Map<string, File>>();
  for (const file of files) {
    const code = caseCode(file, request);
    if (code === undefined) continue;
    const kept = cases.get(code) ?? new Map<string, File>();
    const key = fileKey(file);
    if (!kept.has(key)) kept.set(key, file);
    cases.set(code, kept);
  }
  return [...cases].flatMap(([code, kept]) => {
    const found = [...kept.values()];
    return namesEveryWord(found) ? [{ code, files: found }] : [];
  });
}

const caseKey = ({ code, files }: Case) =>
  JSON.stringify([code, files.map(fileKey).toSorted()]);

export async function uniquePriorCaseCopies(
  tx: Tx,
  conversationId: string,
  request?: PriorRequest,
): Promise<PriorCopy[]> {
  if (!request) return [];
  const pages = await candidatePages(tx, conversationId, request);
  const cases = filesByConversation(pages).flatMap((files) =>
    files.some(stamped) ? [] : casesIn(files, request),
  );
  if (new Set(cases.map(caseKey)).size !== 1) return [];
  return cases[0].files.map(({ id, name, pages, sourceAttachmentId }) => ({
    id,
    name,
    pages,
    sourceAttachmentId,
  }));
}

const origin = alias(attachments, "origin");
const originChat = alias(conversations, "origin_chat");

export async function pdfSources(conversationId: string) {
  const rows = await db
    .select({
      localId: attachments.id,
      attachmentId: origin.id,
      conversationId: origin.conversationId,
      name: origin.name,
    })
    .from(attachments)
    .innerJoin(conversations, eq(conversations.id, attachments.conversationId))
    .innerJoin(
      user,
      and(eq(user.id, conversations.userId), eq(user.role, "buyer")),
    )
    .innerJoin(
      origin,
      and(
        eq(origin.id, attachments.sourceAttachmentId),
        isNotNull(origin.originalSha256),
      ),
    )
    .innerJoin(
      originChat,
      and(
        eq(originChat.id, origin.conversationId),
        eq(originChat.userId, conversations.userId),
      ),
    )
    .where(eq(attachments.conversationId, conversationId));
  return new Map(
    rows.flatMap(({ name, ...pdf }): [string, PdfSource][] =>
      isPdfName(name) ? [[pdf.localId, pdf]] : [],
    ),
  );
}
