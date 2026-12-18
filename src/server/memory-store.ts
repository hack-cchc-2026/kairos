import { and, eq, asc, gt, lt } from "drizzle-orm";
import { db } from "./db";
import { accountMemory, conversations, messages, runs } from "./schema";
import { activeNotes, compact } from "./memory";
import type { MemorySettings } from "../shared/contracts";

export async function preferences(userId: string): Promise<MemorySettings> {
  const [saved] = await db
    .select({ enabled: accountMemory.enabled, notes: accountMemory.notes })
    .from(accountMemory)
    .where(eq(accountMemory.userId, userId));
  return saved ?? { enabled: false, notes: "" };
}
export async function savePreferences(userId: string, value: MemorySettings) {
  if (!value.notes) {
    await db.delete(accountMemory).where(eq(accountMemory.userId, userId));
    return;
  }
  await db
    .insert(accountMemory)
    .values({ userId, ...value })
    .onConflictDoUpdate({ target: accountMemory.userId, set: value });
}
async function olderMessages(id: string, after: number, before: number) {
  return db
    .select({
      position: messages.position,
      role: messages.role,
      text: messages.text,
    })
    .from(messages)
    .innerJoin(runs, eq(messages.runId, runs.id))
    .where(
      and(
        eq(messages.conversationId, id),
        eq(runs.status, "completed"),
        gt(messages.position, after),
        lt(messages.position, before),
      ),
    )
    .orderBy(asc(messages.position))
    .limit(64);
}
async function updateSummary(
  id: string,
  state: { summary: string; through: number },
  before: number,
) {
  let next = state;
  while (next.through + 1 < before) {
    const batch = await olderMessages(id, next.through, before);
    next = compact(next, batch);
    if (batch.length < 64) break;
  }
  if (next.through !== state.through) {
    await db
      .update(conversations)
      .set({ summary: next.summary, summaryThrough: next.through })
      .where(
        and(
          eq(conversations.id, id),
          lt(conversations.summaryThrough, next.through),
        ),
      );
  }
  return next.summary;
}
export async function turnMemory(id: string, before = 0) {
  const [row] = await db
    .select({
      userId: conversations.userId,
      summary: conversations.summary,
      through: conversations.summaryThrough,
    })
    .from(conversations)
    .where(eq(conversations.id, id));
  const summary = await updateSummary(id, row, before);
  const accountNotes = activeNotes(await preferences(row.userId));
  return { summary, accountNotes };
}
