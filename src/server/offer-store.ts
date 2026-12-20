import { and, eq, lte } from "drizzle-orm";
import { db } from "./db";
import { offers, offerHistory } from "./schema";
import { Problem } from "./files";
import { knownId, readPublishedTender, type Tx } from "./tender-store";
import { canWrite, type OfferPart, type Writer } from "../shared/writers";
import { applyOfferWrite, checkSubmit } from "../offers/rules";
import {
  OFFER_SCHEMA_VERSION,
  offerDocument,
  type OfferDocument,
  type OfferWrite,
  type Review,
} from "../offers/schema";

type Owned = { id: string; ownerId: string };

async function lock(tx: Tx, { id, ownerId }: Owned) {
  const [row] = await tx
    .select()
    .from(offers)
    .where(
      and(
        eq(offers.id, knownId(id, "Oferta inexistente.")),
        eq(offers.ownerId, ownerId),
      ),
    )
    .for("update");

  if (!row) throw new Problem(404, "Oferta inexistente.");

  if (
    row.schemaVersion !== OFFER_SCHEMA_VERSION &&
    !(row.status === "submitted" && row.schemaVersion === 3)
  )
    throw new Problem(
      409,
      "La oferta usa la versión de formato " + row.schemaVersion + ".",
    );

  const { tender } = await readPublishedTender(row.tenderId, tx);

  return { current: { ...row, data: offerDocument.parse(row.data) }, tender };
}

export async function createOffer(input: {
  tenderId: string;
  ownerId: string;
}) {
  await readPublishedTender(input.tenderId);

  const [row] = await db
    .insert(offers)
    .values({
      tenderId: input.tenderId,
      ownerId: input.ownerId,
      schemaVersion: OFFER_SCHEMA_VERSION,
    })
    .onConflictDoNothing()
    .returning();

  if (!row)
    throw new Problem(409, "Ya existe una oferta para esta licitación.");

  return row;
}

// A save or a send from the person names the revision it was made from; an
// older one than the stored Oferta is refused.
function checkRevision(current: { revision: number }, baseRevision?: number) {
  if (baseRevision !== undefined && baseRevision !== current.revision)
    throw new Problem(
      409,
      "La Oferta cambió desde que la abriste. Copia lo que escribiste y recarga la página para ver la versión guardada.",
    );
}

// A write built from the stored Oferta, so it builds on what others saved
// while it waited for the lock.
export type PartWrite = OfferWrite | ((data: OfferDocument) => OfferWrite);

// A write of a turn that ended while it waited for the lock commits nothing,
// and a save made from an older revision than the stored one is refused.
export function writeOfferPart(
  input: Owned & {
    writer: Writer;
    runId?: string;
    write: PartWrite;
    signal?: AbortSignal;
    baseRevision?: number;
  },
) {
  return db.transaction(async (tx) => {
    const { current, tender } = await lock(tx, input);

    checkRevision(current, input.baseRevision);
    const write =
      typeof input.write === "function"
        ? input.write(current.data)
        : input.write;
    const data = applyOfferWrite(current, tender, input.writer, write);

    input.signal?.throwIfAborted();
    const [row] = await tx
      .update(offers)
      .set({
        data,
        updatedAt: new Date(),
        revision: current.revision + 1,
        contentRevision: current.revision + 1,
      })
      .where(eq(offers.id, current.id))
      .returning();

    await record(tx, row, input.writer, write.part, input.runId);
    return row;
  });
}

export function submitOffer(
  input: Owned & {
    actor: Writer;
    baseRevision: number;
    acknowledgedIds?: string[];
  },
) {
  return db.transaction(async (tx) => {
    const { current, tender } = await lock(tx, input);

    checkRevision(current, input.baseRevision);

    const ids = input.acknowledgedIds ?? [];
    checkSubmit(current, tender, input.actor, ids);

    const now = new Date();
    const [row] = await tx
      .update(offers)
      .set({
        status: "submitted",
        revision: current.revision + 1,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(offers.id, current.id))
      .returning();

    await record(tx, row, input.actor, "submit", undefined, ids);
    return row;
  });
}

async function record(
  tx: Tx,
  row: typeof offers.$inferSelect,
  writer: Writer,
  part: OfferPart | "submit",
  runId?: string,
  acknowledgedIds?: string[],
) {
  const { id, ownerId, data, status, revision, schemaVersion, updatedAt } = row;
  await tx.insert(offerHistory).values({
    offerId: id,
    accountId: ownerId,
    createdAt: updatedAt,
    acknowledgedIds,
    data,
    status,
    revision,
    schemaVersion,
    writer,
    part,
    runId,
  });
}

// The conversation's names for the person and for Bob with its subagents.
const authorOf = (writer: Writer | null): "user" | "assistant" =>
  writer === "user" ? "user" : "assistant";

// The owner's writes of each part up to the revision a view reads, oldest
// first: which part, whether the person or Bob wrote it, and when. Never the
// snapshot, the account or the Turno. The send has its own entry.
export async function partWrites({ id, ownerId }: Owned, upTo: number) {
  const h = offerHistory;
  const rows = await db
    .select({
      revision: h.revision,
      part: h.part,
      writer: h.writer,
      at: h.createdAt,
    })
    .from(h)
    .where(
      and(eq(h.offerId, id), eq(h.accountId, ownerId), lte(h.revision, upTo)),
    )
    .orderBy(h.revision);

  return rows.flatMap(({ revision, part, writer, at }) =>
    part === null || part === "submit"
      ? []
      : [
          {
            revision,
            part,
            author: authorOf(writer),
            at: at.toISOString(),
          },
        ],
  );
}

export function saveReview(
  input: Owned & {
    writer: Writer;
    part: "buyerReview" | "bidderReview";
    review: Review;
    signal: AbortSignal;
    runId?: string;
  },
) {
  return db.transaction(async (tx) => {
    const { current } = await lock(tx, input);
    if (!canWrite(input.writer, `offer.${input.part}`))
      throw new Problem(403, "No puedes escribir esta revisión.");
    if (current.status !== "draft")
      throw new Problem(409, "La Oferta ya fue enviada.");
    if (
      input.review.revision < current.contentRevision ||
      input.review.revision > current.revision
    )
      throw new Problem(409, "La Oferta cambió. Vuelve a leerla.");
    const data = offerDocument.parse({
      ...current.data,
      [input.part]: input.review,
    });
    input.signal.throwIfAborted();
    const [row] = await tx
      .update(offers)
      .set({ data, updatedAt: new Date(), revision: current.revision + 1 })
      .where(eq(offers.id, current.id))
      .returning();
    await record(tx, row, input.writer, input.part, input.runId);
    return input.review;
  });
}
