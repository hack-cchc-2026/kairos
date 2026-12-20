import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { user } from "./auth-schema";
import { db } from "./db";
import {
  attachmentPages,
  attachments,
  conversations,
  messages,
  offers,
  publishedDocuments,
  runs,
} from "./schema";
import { isPdfName } from "../shared/contracts";
import type { Tx } from "./store";

const publication = z.strictObject({
  attachmentId: z.uuid(),
  section: z.enum(["bases", "annexes"]).optional(),
  title: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .regex(/^[^\p{Cc}\p{Cs}]+$/u),
  originalSha256: z.string().regex(/^[0-9a-f]{64}$/),
  pageCount: z.int().min(1).max(200),
});

export const publicationManifest = z.strictObject({
  conversationId: z.uuid(),
  offerId: z.uuid(),
  tenderId: z.uuid(),
  requestId: z.uuid(),
  documents: z
    .array(publication)
    .min(1)
    .refine(
      (files) =>
        new Set(files.map((file) => file.attachmentId)).size === files.length,
    ),
});

type Manifest = z.infer<typeof publicationManifest>;

async function lockImport(tx: Tx, manifest: Manifest) {
  const [batch] = await tx
    .select({ messageId: messages.id })
    .from(offers)
    .innerJoin(conversations, eq(conversations.id, offers.conversationId))
    .innerJoin(user, eq(user.id, conversations.userId))
    .innerJoin(runs, eq(runs.conversationId, conversations.id))
    .innerJoin(messages, eq(messages.runId, runs.id))
    .where(
      and(
        eq(offers.id, manifest.offerId),
        eq(offers.ownerId, user.id),
        eq(user.role, "supplier"),
        eq(offers.status, "draft"),
        eq(offers.tenderId, manifest.tenderId),
        eq(conversations.id, manifest.conversationId),
        eq(runs.requestId, manifest.requestId),
        eq(runs.status, "completed"),
        eq(messages.role, "user"),
      ),
    )
    .for("update");

  if (!batch)
    throw new Error(
      "No se encontró la importación en la oferta en preparación.",
    );
  return batch.messageId;
}

async function checkBases(
  tx: Tx,
  conversationId: string,
  attachmentId: string,
) {
  const [existing] = await tx
    .select({ id: attachments.id })
    .from(publishedDocuments)
    .innerJoin(attachments, eq(attachments.id, publishedDocuments.attachmentId))
    .where(
      and(
        eq(attachments.conversationId, conversationId),
        eq(publishedDocuments.section, "bases"),
      ),
    );
  if (existing && existing.id !== attachmentId)
    throw new Error("Ya hay un PDF de bases para esta oferta.");
}

async function registerFile(
  tx: Tx,
  messageId: string,
  {
    attachmentId,
    originalSha256,
    pageCount,
    title,
    section,
  }: z.infer<typeof publication>,
) {
  const [source] = await tx
    .select({
      name: attachments.name,
      conversationId: attachments.conversationId,
    })
    .from(attachments)
    .innerJoin(
      attachmentPages,
      eq(attachments.id, attachmentPages.attachmentId),
    )
    .where(
      and(
        eq(attachments.id, attachmentId),
        eq(attachments.messageId, messageId),
        eq(attachments.originalSha256, originalSha256),
      ),
    )
    .groupBy(attachments.id)
    .having(sql`count(*) = ${pageCount} and min(${attachmentPages.page}) = 1
      and max(${attachmentPages.page}) = ${pageCount}`);

  if (!source)
    throw new Error(
      "El archivo o sus páginas no coinciden con la importación.",
    );

  if (section === "bases") {
    if (!isPdfName(source.name))
      throw new Error("Las bases originales requieren un PDF.");
    await checkBases(tx, source.conversationId, attachmentId);
  }

  await recordPublication(tx, { attachmentId, title, section });
}

async function recordPublication(
  tx: Tx,
  {
    attachmentId,
    title,
    section,
  }: Pick<z.infer<typeof publication>, "attachmentId" | "title" | "section">,
) {
  await tx
    .insert(publishedDocuments)
    .values({ attachmentId, title, section })
    .onConflictDoNothing();
  const [saved] = await tx
    .select({
      title: publishedDocuments.title,
      section: publishedDocuments.section,
    })
    .from(publishedDocuments)
    .where(eq(publishedDocuments.attachmentId, attachmentId));

  if (saved.title !== title || saved.section !== (section ?? null))
    throw new Error("El documento ya tiene otro título o sección.");
}

export function registerPublications(manifest: Manifest) {
  return db.transaction(async (tx) => {
    const messageId = await lockImport(tx, manifest);
    for (const file of manifest.documents)
      await registerFile(tx, messageId, file);
  });
}
