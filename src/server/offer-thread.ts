import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { conversations, offers, tenders } from "./schema";
import { Problem } from "./files";
import { readPublishedTender } from "./tender-store";
import {
  OFFER_SCHEMA_VERSION,
  offerDocument,
  type OfferStatus,
  type OfferEdit,
  type OfferSend,
} from "../offers/schema";
import { partWrites, submitOffer, writeOfferPart } from "./offer-store";
import { sameRegion } from "../offers/company";
import { sendIssues } from "../offers/rules";
import { recommendationOf } from "../offers/viability";
import { publicTender } from "../tenders/rules";
import { tenderDocument, type PublicTender } from "../tenders/schema";

export const tenderFilter = z.strictObject({
  min: z.coerce.number().int().nonnegative().optional(),
  max: z.coerce.number().int().nonnegative().optional(),
  region: z.string().trim().min(1).max(120).optional(),
});

export type TenderFilter = z.infer<typeof tenderFilter>;

// Published tenders by the range of their available budget and their region,
// with the Oferta the person already opened for each one.
export async function listPublishedTenders(
  ownerId: string,
  filter: TenderFilter,
) {
  const rows = await db
    .select({
      id: tenders.id,
      data: tenders.data,
      conversationId: offers.conversationId,
      offerStatus: offers.status,
    })
    .from(tenders)
    .leftJoin(
      offers,
      and(eq(offers.tenderId, tenders.id), eq(offers.ownerId, ownerId)),
    )
    .where(eq(tenders.status, "published"))
    .orderBy(tenders.publishedAt);

  return rows.flatMap((row) => {
    const tender = publicTender(tenderDocument.parse(row.data));

    return matches(filter, tender) ? [summary(row, tender)] : [];
  });
}

const amountOf = ({ budget }: PublicTender) =>
  typeof budget.available === "number" ? budget.available : null;

// A tender with no amount only passes when no amount was asked for.
function inRange(amount: number | null, { min, max }: TenderFilter) {
  if (amount === null) return min === undefined && max === undefined;

  return (min ?? 0) <= amount && amount <= (max ?? Infinity);
}

const matches = (filter: TenderFilter, tender: PublicTender) =>
  inRange(amountOf(tender), filter) &&
  (filter.region === undefined ||
    sameRegion(filter.region, tender.general.buyer.region));

function summary(
  row: {
    id: string;
    conversationId: string | null;
    offerStatus: OfferStatus | null;
  },
  tender: PublicTender,
) {
  const closing = tender.schedule.closing;
  const offer =
    row.conversationId && row.offerStatus
      ? { conversationId: row.conversationId, status: row.offerStatus }
      : null;

  return {
    id: row.id,
    name: tender.general.name,
    buyer: tender.general.buyer.name,
    region: tender.general.buyer.region,
    available: amountOf(tender),
    closing: typeof closing === "string" ? closing : null,
    procedure: tender.procedure.type,
    offer,
  };
}

export type TenderSummary = Awaited<
  ReturnType<typeof listPublishedTenders>
>[number];

// The person chooses a tender: its Oferta opens in a conversation of its own.
// Choosing it again returns the same Oferta and conversation. An Oferta stored
// before Ofertas had a conversation gets one here.
export function openOffer(input: { tenderId: string; ownerId: string }) {
  return db.transaction(async (tx) => {
    const { id: tenderId, tender } = await readPublishedTender(
      input.tenderId,
      tx,
    );
    const { ownerId } = input;

    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${tenderId + "/" + ownerId}))`,
    );

    const [existing] = await tx
      .select({ offerId: offers.id, conversationId: offers.conversationId })
      .from(offers)
      .where(and(eq(offers.tenderId, tenderId), eq(offers.ownerId, ownerId)));

    if (existing?.conversationId)
      return {
        offerId: existing.offerId,
        conversationId: existing.conversationId,
      };

    const [conversation] = await tx
      .insert(conversations)
      .values({
        userId: ownerId,
        title:
          typeof tender.general.name === "string"
            ? tender.general.name
            : undefined,
      })
      .returning({ id: conversations.id });

    if (existing) {
      await tx
        .update(offers)
        .set({ conversationId: conversation.id })
        .where(eq(offers.id, existing.offerId));

      return { offerId: existing.offerId, conversationId: conversation.id };
    }

    const [offer] = await tx
      .insert(offers)
      .values({
        tenderId,
        ownerId,
        schemaVersion: OFFER_SCHEMA_VERSION,
        conversationId: conversation.id,
      })
      .returning({ id: offers.id });

    return { offerId: offer.id, conversationId: conversation.id };
  });
}

export async function ownerOfConversation(conversationId: string) {
  const [row] = await db
    .select({ userId: conversations.userId })
    .from(conversations)
    .where(eq(conversations.id, conversationId));

  if (!row) throw new Problem(404, "Conversación no disponible.");

  return row.userId;
}

// The Oferta of a conversation, only when the conversation's owner owns it too.
export async function offerOfConversation(conversationId: string) {
  const [row] = await db
    .select(getTableColumns(offers))
    .from(offers)
    .innerJoin(
      conversations,
      and(
        eq(conversations.id, offers.conversationId),
        eq(conversations.userId, offers.ownerId),
      ),
    )
    .where(eq(offers.conversationId, conversationId));

  if (!row) return null;

  if (
    row.schemaVersion !== OFFER_SCHEMA_VERSION &&
    !(row.status === "submitted" && row.schemaVersion === 3)
  )
    throw new Problem(
      409,
      "La oferta usa la versión de formato " + row.schemaVersion + ".",
    );

  return { ...row, data: offerDocument.parse(row.data) };
}

// What the person sees of the Oferta in its conversation, with the tender it answers.
export async function offerView(conversationId: string) {
  const offer = await offerOfConversation(conversationId);

  if (!offer) return null;

  const [{ tender }, history] = await Promise.all([
    readPublishedTender(offer.tenderId),
    partWrites(offer, offer.revision),
  ]);

  return { ...offerSnapshot(offer, tender), history };
}

// Both readers must calculate review freshness against the same content revision.
export function offerSnapshot(
  offer: NonNullable<Awaited<ReturnType<typeof offerOfConversation>>>,
  tender: PublicTender,
) {
  return {
    id: offer.id,
    status: offer.status,
    // A save names it, so it cannot replace a newer Oferta.
    revision: offer.revision,
    submittedAt: offer.submittedAt?.toISOString() ?? null,
    tender: { id: offer.tenderId, ...tender },
    data: offer.data,
    // Computed once the three areas of the Viabilidad are written (ADR 0033).
    recommendation: recommendationOf(offer.data),
    // What still blocks sending, with the same check the send runs.
    issues:
      offer.status === "submitted" ? [] : sendIssues(offer.data, tender, offer),
  };
}

export type OfferView = NonNullable<Awaited<ReturnType<typeof offerView>>>;

// The person writes a part of the Oferta of the conversation, under the same
// format and permissions as any writer, and reads it back.
export async function writeOffer(
  conversationId: string,
  { baseRevision, write }: OfferEdit,
) {
  const offer = await offerOfConversation(conversationId);

  if (!offer) throw new Problem(404, "Esta conversación no tiene una Oferta.");

  await writeOfferPart({
    id: offer.id,
    ownerId: offer.ownerId,
    writer: "user",
    write,
    baseRevision,
  });

  return offerView(conversationId);
}

// Only the person sends, from the revision they read. A sent Oferta is frozen.
export async function sendOffer(
  conversationId: string,
  { baseRevision, acknowledgedIds }: OfferSend,
) {
  const offer = await offerOfConversation(conversationId);

  if (!offer) throw new Problem(404, "Esta conversación no tiene una Oferta.");

  await submitOffer({
    id: offer.id,
    ownerId: offer.ownerId,
    actor: "user",
    acknowledgedIds,
    baseRevision,
  });

  return offerView(conversationId);
}
