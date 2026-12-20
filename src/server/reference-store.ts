import { and, asc, desc, eq, exists, sql } from "drizzle-orm";
import {
  referenceTenders,
  type ReferenceChoice,
  type ReferenceCode,
} from "../tenders/reference-tenders";
import { db } from "./db";
import { sourceAttachmentId, type PriorCopy } from "./prior-materials";
import { attachmentPages, attachments, conversations } from "./schema";

// The latest read of each file that names the tender, from the account's own
// conversations. A file loaded twice counts once.
function registered(ownerId: string, code: ReferenceCode) {
  const pattern = `(^|[^[:alnum:]])${code}([^[:alnum:]]|$)`;
  return db
    .selectDistinctOn([attachments.name], {
      id: attachments.id,
      sourceAttachmentId,
      name: attachments.name,
      pages: sql<number>`(select count(*)::int from ${attachmentPages} where ${attachmentPages.attachmentId} = ${attachments.id})`,
    })
    .from(attachments)
    .innerJoin(conversations, eq(conversations.id, attachments.conversationId))
    .where(
      and(
        eq(conversations.userId, ownerId),
        sql`${attachments.name} ~* ${pattern}`,
        exists(
          db
            .select({ one: sql`1` })
            .from(attachmentPages)
            .where(eq(attachmentPages.attachmentId, attachments.id)),
        ),
      ),
    )
    .orderBy(asc(attachments.name), desc(attachments.createdAt));
}

// The tenders the buyer can start from: only those whose documents are loaded.
export async function listReferenceTenders(
  ownerId: string,
): Promise<ReferenceChoice[]> {
  const found = await Promise.all(
    referenceTenders.map(async (tender) => ({
      ...tender,
      documents: (await registered(ownerId, tender.code)).map(
        ({ name, pages }) => ({ name, pages }),
      ),
    })),
  );
  return found.filter(({ documents }) => documents.length > 0);
}

// The pages already read, under new ids, ready to attach to a conversation's
// first message. Nothing is read or scanned again. A file the conversation
// already holds is left out, so a retry never doubles it.
export async function referenceDocuments(input: {
  ownerId: string;
  conversationId: string;
  code: ReferenceCode;
}): Promise<PriorCopy[]> {
  const held = new Set(
    (
      await db
        .select({ name: attachments.name })
        .from(attachments)
        .where(eq(attachments.conversationId, input.conversationId))
    ).map(({ name }) => name),
  );
  const files = (await registered(input.ownerId, input.code)).filter(
    ({ name }) => !held.has(name),
  );
  const copied: PriorCopy[] = [];
  for (const { id, name, sourceAttachmentId } of files) {
    const pages = await db
      .select({ text: attachmentPages.text })
      .from(attachmentPages)
      .where(eq(attachmentPages.attachmentId, id))
      .orderBy(asc(attachmentPages.page));
    copied.push({
      id: crypto.randomUUID(),
      sourceAttachmentId,
      name,
      pages: pages.map(({ text }) => text),
    });
  }
  return copied;
}
