import { sql } from "drizzle-orm";
import {
  pgTable,
  boolean,
  uuid,
  text,
  timestamp,
  integer,
  jsonb,
  unique,
  index,
  uniqueIndex,
  foreignKey,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import type { Source } from "../shared/contracts";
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
  },
  (t) => [
    unique().on(t.conversationId, t.id),
    unique().on(t.conversationId, t.position),
    unique().on(t.runId, t.role),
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
    pages: jsonb().$type<string[]>().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.conversationId, t.messageId],
      foreignColumns: [messages.conversationId, messages.id],
    }),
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
    sources: evidence(),
  },
  (t) => [
    unique().on(t.documentId, t.revision),
    foreignKey({
      columns: [t.conversationId, t.runId],
      foreignColumns: [runs.conversationId, runs.id],
    }),
  ],
);
