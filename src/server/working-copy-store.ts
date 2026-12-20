import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "./db";
import {
  attachmentPages,
  attachments,
  conversations,
  offers,
  publishedDocuments,
  workingCopyRevisions,
} from "./schema";
import { Problem } from "./files";
import { knownId, type Tx } from "./tender-store";
import { nextCopyRevision } from "../offers/rules";
import { bodyFromText } from "../shared/univer";
import { workingCopyBody, type WorkingCopyWrite } from "../shared/working-copy";
import type { Artifact } from "../shared/contracts";

type Client = Tx | typeof db;
type Scope = { conversationId: string; ownerId: string; attachmentId: string };
type Published = { title: string; offerId: string; createdAt: Date };
type Revision = typeof workingCopyRevisions.$inferSelect;
type Copy = Pick<Artifact, "document" | "revision"> & { createdAt: Date };

const missing = "Documento publicado no disponible.";

export const ownedOffer = and(
  eq(offers.conversationId, conversations.id),
  eq(offers.ownerId, conversations.userId),
);

async function published(client: Client, scope: Scope): Promise<Published> {
  const [document] = await client
    .select({
      title: publishedDocuments.title,
      offerId: offers.id,
      createdAt: publishedDocuments.createdAt,
    })
    .from(publishedDocuments)
    .innerJoin(attachments, eq(attachments.id, publishedDocuments.attachmentId))
    .innerJoin(conversations, eq(conversations.id, attachments.conversationId))
    .innerJoin(offers, ownedOffer)
    .where(
      and(
        eq(
          publishedDocuments.attachmentId,
          knownId(scope.attachmentId, missing),
        ),
        eq(conversations.id, scope.conversationId),
        eq(conversations.userId, scope.ownerId),
      ),
    );

  if (!document) throw new Problem(404, missing);

  return document;
}

async function latest(
  client: Client,
  attachmentId: string,
): Promise<Revision | undefined> {
  const [row] = await client
    .select()
    .from(workingCopyRevisions)
    .where(eq(workingCopyRevisions.attachmentId, attachmentId))
    .orderBy(desc(workingCopyRevisions.revision))
    .limit(1);

  return row;
}

async function original(client: Client, attachmentId: string) {
  const pages = await client
    .select({ text: attachmentPages.text })
    .from(attachmentPages)
    .where(eq(attachmentPages.attachmentId, attachmentId))
    .orderBy(asc(attachmentPages.page));

  return bodyFromText(pages.map((page) => page.text).join("\n\n"));
}

function artifactOf(
  attachmentId: string,
  { title }: Published,
  { document, revision, createdAt }: Copy,
): Artifact {
  return {
    documentId: attachmentId,
    title,
    document,
    revision,
    author: "user",
    createdAt: createdAt.toISOString(),
  };
}

export async function readWorkingCopy(scope: Scope): Promise<Artifact> {
  const registered = await published(db, scope);
  const row = await latest(db, scope.attachmentId);
  const copy = row
    ? { ...row, document: workingCopyBody.parse(row.document) }
    : {
        revision: 0,
        document: await original(db, scope.attachmentId),
        createdAt: registered.createdAt,
      };

  return artifactOf(scope.attachmentId, registered, copy);
}

export function writeWorkingCopy(scope: Scope, write: WorkingCopyWrite) {
  return db.transaction(async (tx) => {
    const registered = await published(tx, scope);
    const [offer] = await tx
      .select({ status: offers.status })
      .from(offers)
      .where(eq(offers.id, registered.offerId))
      .for("update");
    const current = await latest(tx, scope.attachmentId);
    const [saved] = await tx
      .insert(workingCopyRevisions)
      .values({
        attachmentId: scope.attachmentId,
        revision: nextCopyRevision(
          offer.status,
          current?.revision ?? 0,
          write.baseRevision,
        ),
        document: write.document,
      })
      .returning();

    return artifactOf(scope.attachmentId, registered, {
      ...saved,
      document: write.document,
    });
  });
}
