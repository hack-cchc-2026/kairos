import { and, desc, eq } from "drizzle-orm";
import type { AgentId } from "../shared/agents";
import { OFFER_SCHEMA_VERSION, offerDocument } from "../offers/schema";
import { submitIssues } from "../offers/rules";
import { publicTender } from "../tenders/rules";
import { instant, type TenderDocument } from "../tenders/schema";
import { nameOr } from "../workspace/common";
import type { Listing, Phase } from "../workspace/model";
import { isClosed, phaseOf, reviewReady } from "../workspace/phase";
import { db } from "./db";
import { conversations, offers, tenders } from "./schema";
import { parseStored, storedReview } from "./tender-store";

const closingOf = (schedule: TenderDocument["schedule"]) => {
  const closing = instant.safeParse(schedule?.closing);

  return closing.success ? closing.data : null;
};

const listing = (
  conversationId: string,
  title: string,
  phase: Phase,
  entity: string,
  closing: string | null,
): Listing => ({
  conversationId,
  title,
  entity,
  code: null,
  phase,
  closing,
  closed: isClosed(phase),
});

// Every Licitación of the buyer that has a conversation. A conversation that
// stored none is no Licitación and stays out of the list.
async function buyerListings(userId: string): Promise<Listing[]> {
  const rows = await db
    .select({
      conversationId: conversations.id,
      title: conversations.title,
      tender: tenders,
    })
    .from(conversations)
    .innerJoin(
      tenders,
      and(
        eq(tenders.conversationId, conversations.id),
        eq(tenders.ownerId, conversations.userId),
      ),
    )
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt));

  return Promise.all(
    rows.map(async ({ conversationId, title, tender }) => {
      const { status, data } = parseStored(tender);

      return listing(
        conversationId,
        nameOr(data.general?.name, title),
        phaseOf(status, reviewReady(await storedReview(tender))),
        data.general?.buyer.name ?? "",
        closingOf(data.schedule),
      );
    }),
  );
}

// Every Oferta of the supplier that has a conversation of its own.
async function supplierListings(userId: string): Promise<Listing[]> {
  const rows = await db
    .select({
      conversationId: conversations.id,
      title: conversations.title,
      offer: offers,
      tender: tenders,
    })
    .from(offers)
    .innerJoin(
      conversations,
      and(
        eq(conversations.id, offers.conversationId),
        eq(conversations.userId, offers.ownerId),
      ),
    )
    .innerJoin(tenders, eq(tenders.id, offers.tenderId))
    .where(eq(offers.ownerId, userId))
    .orderBy(desc(conversations.updatedAt));

  return rows.map(({ conversationId, title, offer, tender }) => {
    const published = publicTender(parseStored(tender).data);
    const sendable =
      offer.schemaVersion === OFFER_SCHEMA_VERSION &&
      submitIssues(offerDocument.parse(offer.data), published).length === 0;

    return listing(
      conversationId,
      nameOr(published.general.name, title),
      phaseOf(offer.status, sendable),
      published.general.buyer.name,
      closingOf(published.schedule),
    );
  });
}

// The home list of the signed-in account, newest first, filtered by owner as
// the conversation list is.
export function listWorkspaces({
  userId,
  agent,
}: {
  userId: string;
  agent: AgentId;
}) {
  return agent === "kai" ? buyerListings(userId) : supplierListings(userId);
}
