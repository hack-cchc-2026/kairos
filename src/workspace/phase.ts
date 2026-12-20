import type { OfferStatus } from "../offers/schema";
import type { TenderStatus } from "../tenders/schema";
import type { Phase } from "./model";

// The final review is all that is left of a Licitación: its amount is
// confirmed and nothing blocks publishing.
export const reviewReady = (
  review: { confirmed: boolean; blockers: string[] } | undefined,
) => review?.confirmed === true && review.blockers.length === 0;

// Where a Licitación or an Oferta stands, for the home list and the header.
// `reviewable` says only the final step is left: for KAI, a draft ready for
// its final review; for Bob, an Oferta nothing blocks.
export function phaseOf(
  status: TenderStatus | OfferStatus | null,
  reviewable: boolean,
): Phase {
  if (status === "published") return "published";
  if (status === "submitted") return "sent";

  return status === "draft" && reviewable ? "reviewing" : "preparing";
}

export const isClosed = (phase: Phase) =>
  phase === "published" || phase === "sent";
