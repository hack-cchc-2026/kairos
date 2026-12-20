import { and, asc, eq } from "drizzle-orm";
import { db } from "./db";
import { offers, tenders } from "./schema";
import { parseStored } from "./tender-store";
import { publicTender } from "../tenders/rules";
import { offerDocument } from "../offers/schema";
import { annexesView, technicalView } from "../offers/view";
import { economicLines, economicTotal } from "../offers/pricing";

// The Ofertas sent to the buyer's own tenders, as the buyer reads them: the
// Anexos and technical offer in the published order and words, and each
// Partida's price with the total. The bidder's Viabilidad, APU and doubts stay
// with the bidder.
export async function receivedOffers(ownerId: string) {
  const rows = await db
    .select({ offer: offers, tender: tenders })
    .from(offers)
    .innerJoin(tenders, eq(offers.tenderId, tenders.id))
    .where(and(eq(tenders.ownerId, ownerId), eq(offers.status, "submitted")))
    .orderBy(asc(tenders.publishedAt), asc(offers.submittedAt));

  return rows.map(({ offer, tender }) => {
    const published = publicTender(parseStored(tender).data);
    const data = offerDocument.parse(offer.data);
    const lines = economicLines(published, data);

    return {
      id: offer.id,
      tenderId: tender.id,
      tenderName: published.general.name,
      submittedAt: offer.submittedAt?.toISOString() ?? null,
      annexes: annexesView(published, data.annexes),
      technical: technicalView(published, data.technical),
      economic: lines.map(
        ({ id, description, unit, quantity, unitPrice, total }) => ({
          id,
          description,
          unit,
          quantity,
          unitPrice,
          total,
        }),
      ),
      total: economicTotal(lines),
    };
  });
}

export type ReceivedOffer = Awaited<ReturnType<typeof receivedOffers>>[number];
