import { sql } from "drizzle-orm";
import {
  pgTable,
  boolean,
  uuid,
  text,
  timestamp,
  integer,
  bigint,
  jsonb,
  unique,
  index,
  uniqueIndex,
  foreignKey,
  customType,
  numeric,
  primaryKey,
  check,
  pgSchema,
} from "drizzle-orm/pg-core";
import { writers, offerPartNames } from "../shared/writers";
import { user } from "./auth-schema";
import type { Source } from "../shared/contracts";
import type { UniverBody } from "../shared/univer";
import { tenderStatuses, type TenderDocument } from "../tenders/schema";
import type { Need } from "../tenders/history";
import { offerStatuses, type OfferDocument } from "../offers/schema";
import type { CompanyProfile } from "../offers/company";
const base = () => ({
  id: uuid().defaultRandom().primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
export const accountMemory = pgTable("account_memory", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  enabled: boolean().notNull().default(false),
  notes: text().notNull(),
});
export const conversations = pgTable(
  "conversations",
  {
    ...base(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    summary: text().notNull().default(""),
    summaryThrough: integer("summary_through").notNull().default(0),
    title: text().notNull().default("Nueva conversación"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index().on(t.userId, t.updatedAt)],
);
const child = () => ({
  ...base(),
  conversationId: uuid("conversation_id")
    .notNull()
    .references(() => conversations.id),
});
export const runs = pgTable(
  "runs",
  {
    ...child(),
    requestId: uuid("request_id").notNull(),
    inputHash: text("input_hash").notNull(),
    status: text({ enum: ["running", "completed", "failed"] })
      .notNull()
      .default("running"),
    deadline: timestamp({ withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    model: text().notNull(),
    usage: jsonb(),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" })
      .notNull()
      .default(0),
    errorCode: text("error_code"),
  },
  (t) => [
    unique().on(t.conversationId, t.requestId),
    unique().on(t.conversationId, t.id),
    uniqueIndex("one_active")
      .on(t.conversationId)
      .where(sql`${t.status}='running'`),
  ],
);
const evidence = () => jsonb().$type<Source[]>().notNull().default([]);
export const messages = pgTable(
  "messages",
  {
    ...child(),
    runId: uuid("run_id").notNull(),
    position: integer().notNull(),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    text: text().notNull(),
    sources: evidence(),
    speechClaimedAt: timestamp("speech_claimed_at", { withTimezone: true }),
  },
  (t) => [
    unique().on(t.conversationId, t.id),
    unique().on(t.conversationId, t.position),
    unique().on(t.runId, t.role),
    check(
      "speech_claims_replies",
      sql`${t.role}='assistant' or ${t.speechClaimedAt} is null`,
    ),
    foreignKey({
      columns: [t.conversationId, t.runId],
      foreignColumns: [runs.conversationId, runs.id],
    }),
  ],
);
export const attachments = pgTable(
  "attachments",
  {
    ...child(),
    messageId: uuid("message_id").notNull(),
    name: text().notNull(),
    originalSha256: text("original_sha256"),
    sourceAttachmentId: uuid("source_attachment_id"),
  },
  (t) => [
    check(
      "attachment_original_sha256",
      sql`${t.originalSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "attachment_source_owns_original",
      sql`${t.sourceAttachmentId} is null or ${t.originalSha256} is null`,
    ),
    foreignKey({
      columns: [t.conversationId, t.messageId],
      foreignColumns: [messages.conversationId, messages.id],
    }),
    foreignKey({
      columns: [t.sourceAttachmentId],
      foreignColumns: [t.id],
    }).onDelete("restrict"),
    index().on(t.sourceAttachmentId),
  ],
);
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
export const attachmentPages = pgTable(
  "attachment_pages",
  {
    attachmentId: uuid("attachment_id")
      .notNull()
      .references(() => attachments.id),
    page: integer().notNull(),
    text: text().notNull(),
    search: tsvector()
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('spanish', text)`),
  },
  (t) => [
    primaryKey({ columns: [t.attachmentId, t.page] }),
    index().using("gin", t.search),
  ],
);
export const artifacts = pgTable(
  "artifacts",
  {
    ...child(),
    documentId: uuid("document_id").notNull(),
    revision: integer().notNull(),
    author: text({ enum: ["user", "assistant"] }).notNull(),
    runId: uuid("run_id").unique(),
    title: text().notNull(),
    body: text().notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    document: jsonb().$type<UniverBody>(),
    sources: evidence(),
  },
  (t) => [
    unique().on(t.documentId, t.revision),
    foreignKey({
      columns: [t.conversationId, t.runId],
      foreignColumns: [runs.conversationId, runs.id],
    }),
    check(
      "artifacts_document_format",
      sql`(${t.schemaVersion} = 1 and ${t.document} is null) or (${t.schemaVersion} = 2 and ${t.document} is not null)`,
    ),
  ],
);

const owner = () =>
  text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "restrict" });
const ownedDocument = () => ({
  ...base(),
  ownerId: owner(),
  schemaVersion: integer("schema_version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
// Each agent owns a schema for the data it produces; the engine tables stay in public.
export const kai = pgSchema("kai");
export const bob = pgSchema("bob");
export const tenders = kai.table(
  "tenders",
  {
    ...ownedDocument(),
    conversationId: uuid("conversation_id")
      .unique()
      .references(() => conversations.id, { onDelete: "restrict" }),
    revision: integer().notNull().default(0),
    need: jsonb().$type<Need>(),
    amountVersion: uuid("amount_version").notNull().defaultRandom(),
    status: text({ enum: tenderStatuses }).notNull().default("draft"),
    data: jsonb().$type<TenderDocument>().notNull().default({}),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    index().on(t.status, t.publishedAt),
    index().on(t.ownerId),
    check("tenders_status", sql`${t.status} in ('draft', 'published')`),
    check("tenders_schema_version", sql`${t.schemaVersion} > 0`),
    check(
      "tenders_published_at",
      sql`(${t.status} = 'published') = (${t.publishedAt} is not null)`,
    ),
  ],
);
export const amountConfirmations = kai.table(
  "tender_amount_confirmations",
  {
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    version: uuid("version").notNull(),
    confirmedBy: text("confirmed_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    amount: bigint("amount", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenderId, t.version] }),
    index().on(t.confirmedBy),
    check("confirmed_clp", sql`${t.amount} between 0 and 9007199254740991`),
  ],
);
export const technicalHistory = kai.table(
  "technical_history",
  {
    ...base(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    revision: integer().notNull(),
    schemaVersion: integer("schema_version").notNull(),
    data: jsonb().$type<TenderDocument>().notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "restrict" }),
    writer: text({ enum: ["user", "bases-writer"] }).notNull(),
    clauseId: text("clause_id").notNull(),
    action: text({ enum: ["propose", "edit", "reject", "accept"] }).notNull(),
    previous: text().notNull(),
    proposal: text(),
  },
  (t) => [
    unique().on(t.tenderId, t.revision),
    index().on(t.accountId),
    index().on(t.runId),
    check("technical_version", sql`${t.revision}>0 and ${t.schemaVersion}>0`),
    check(
      "technical_author",
      sql`(${t.writer}='user' and ${t.runId} is null and ${t.action} in ('edit','reject','accept')) or (${t.writer}='bases-writer' and ${t.runId} is not null and ${t.action}='propose')`,
    ),
    check(
      "technical_proposal",
      sql`${t.action}='edit' or ${t.proposal} is not null`,
    ),
  ],
);
export const offers = bob.table(
  "offers",
  {
    ...ownedDocument(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    revision: integer().notNull().default(0),
    contentRevision: integer("content_revision").notNull().default(0),
    status: text({ enum: offerStatuses }).notNull().default("draft"),
    data: jsonb().$type<OfferDocument>().notNull().default({}),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    // The conversation where the person prepares this Oferta with Bob.
    conversationId: uuid("conversation_id")
      .unique()
      .references(() => conversations.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique().on(t.tenderId, t.ownerId),
    index().on(t.ownerId),
    check(
      "offer_revision",
      sql`${t.contentRevision} between 0 and ${t.revision}`,
    ),
    check("offers_status", sql`${t.status} in ('draft', 'submitted')`),
    check("offers_schema_version", sql`${t.schemaVersion} > 0`),
    check(
      "offers_submitted_at",
      sql`(${t.status} = 'submitted') = (${t.submittedAt} is not null)`,
    ),
  ],
);
// Ficha de empresa: one per supplier account, replaced whole when the person edits it.
export const companyProfiles = bob.table(
  "company_profiles",
  {
    ownerId: text("owner_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    schemaVersion: integer("schema_version").notNull(),
    data: jsonb().$type<CompanyProfile>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    check("company_profiles_schema_version", sql`${t.schemaVersion} > 0`),
  ],
);

export const offerHistory = bob.table(
  "offer_history",
  {
    ...base(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "restrict" }),
    revision: integer().notNull(),
    schemaVersion: integer("schema_version").notNull(),
    status: text({ enum: offerStatuses }).notNull(),
    data: jsonb().$type<OfferDocument>().notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    writer: text({ enum: writers }),
    acknowledgedIds: text("acknowledged_ids").array(),
    part: text({ enum: [...offerPartNames, "submit"] }),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique().on(t.offerId, t.revision),
    index().on(t.accountId),
    index().on(t.runId),
    check(
      "history_acknowledgement",
      sql`(${t.part} is not distinct from 'submit')=(${t.acknowledgedIds} is not null)`,
    ),
    check("history_version", sql`${t.revision}>0 and ${t.schemaVersion}>0`),
    check("history_status", sql`${t.status} in ('draft','submitted')`),
    check(
      "history_author",
      sql`(${t.writer} is null and ${t.part} is null and ${t.revision}=1 and ${t.runId} is null) or
 (${t.writer} is not null and ${t.part} is not null and ${t.writer} in ('user','legal-analyst','financial-analyst','technical-analyst','buyer-advocate','bidder-advocate')
 and ${t.part} in ('legalViability','economicViability','technicalViability','annexes','technical','apu','economic','doubts','buyerReview','bidderReview','submit')
 and (${t.status}='submitted')=(${t.part}='submit') and (${t.part}<>'submit' or ${t.writer}='user'))`,
    ),
  ],
);

export const publishedDocuments = bob.table(
  "published_documents",
  {
    attachmentId: uuid("attachment_id")
      .primaryKey()
      .references(() => attachments.id, { onDelete: "restrict" }),
    title: text().notNull(),
    section: text({ enum: ["bases", "annexes"] }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    check(
      "published_document_section",
      sql`${t.section} in ('bases','annexes')`,
    ),
    check(
      "published_document_title",
      sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 180`,
    ),
  ],
);

export const workingCopyRevisions = bob.table(
  "working_copy_revisions",
  {
    attachmentId: uuid("attachment_id").notNull(),
    revision: integer().notNull(),
    document: jsonb().$type<UniverBody>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.attachmentId, t.revision] }),
    foreignKey({
      name: "working_copy_revisions_document_fk",
      columns: [t.attachmentId],
      foreignColumns: [publishedDocuments.attachmentId],
    }).onDelete("restrict"),
    check("working_copy_revision", sql`${t.revision} > 0`),
  ],
);
