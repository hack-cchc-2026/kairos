import { eq } from "drizzle-orm";
import { db } from "../src/server/db";
import { admit } from "../src/server/store";
import { conversations, runs, tenders } from "../src/server/schema";
import { demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { technicalDraft, extension, disposal } from "./technical-fixture";

export async function seedTechnical(ownerId: string, published = false) {
  const [chat] = await db
    .insert(conversations)
    .values({ userId: ownerId })
    .returning();
  const attachmentId = crypto.randomUUID();
  const { run } = await admit(
    chat.id,
    {
      requestId: crypto.randomUUID(),
      inputHash: "test",
      text: "Revisar las Bases técnicas",
      model: "demo",
      timeoutMs: 60000,
    },
    [
      {
        id: attachmentId,
        name: "Anterior.pdf",
        pages: ["Alcance. " + extension, "Retiro. " + disposal],
      },
    ],
  );
  await db
    .update(runs)
    .set({ status: "completed", finishedAt: new Date() })
    .where(eq(runs.id, run.id));
  const draft = technicalDraft(attachmentId);
  // Other suites list every published tender through the public schema,
  // so a published fixture completes the Licitación around the same Bases.
  const [row] = await db
    .insert(tenders)
    .values({
      ownerId,
      conversationId: chat.id,
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: published ? { ...demoTender, ...draft } : draft,
      status: published ? "published" : "draft",
      publishedAt: published ? new Date() : null,
    })
    .returning();
  return { conversation: { id: chat.id, ownerId }, row, runId: run.id };
}
