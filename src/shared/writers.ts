import { agents, type AgentId, type SubagentId } from "./agents";

export const tenderPartNames = [
  "requirement",
  "previousTender",
  "general",
  "items",
  "sources",
  "costing",
  "procedure",
  "schedule",
  "budget",
  "requisites",
  "criteria",
  "bases",
  "annexes",
  "technicalOffer",
  "findings",
  "approvals",
] as const;

// Each area of the Viabilidad is its own part, and the APU splits into the
// structure of each Partida (apu) and its prices (economic) (ADR 0033).
export const offerPartNames = [
  "legalViability",
  "economicViability",
  "technicalViability",
  "annexes",
  "technical",
  "apu",
  "economic",
  "doubts",
  "buyerReview",
  "bidderReview",
] as const;

export type TenderPart = (typeof tenderPartNames)[number];
export type OfferPart = (typeof offerPartNames)[number];

export const writers = [
  ...agents.kai.subagents,
  ...agents.bob.subagents,
  "kai",
  "bob",
  "user",
] as const;

export type Writer = SubagentId | AgentId | "user";

export type Scope =
  | `tender.${TenderPart}`
  | "tender.publish"
  | `offer.${OfferPart}`
  | "offer.submit";

const scopes = {
  kai: ["tender.publish"],
  // Only the person sends the Oferta (ADR 0024).
  bob: [],
  "history-analyst": [
    "tender.requirement",
    "tender.previousTender",
    "tender.general",
    "tender.items",
    "tender.sources",
    "tender.budget",
  ],
  "budget-estimator": ["tender.costing", "tender.procedure", "tender.schedule"],
  "bases-writer": [
    "tender.requisites",
    "tender.criteria",
    "tender.bases",
    "tender.annexes",
    "tender.technicalOffer",
  ],
  "consistency-reviewer": ["tender.findings"],
  "legal-analyst": ["offer.legalViability", "offer.annexes", "offer.doubts"],
  "financial-analyst": ["offer.economicViability", "offer.economic"],
  "technical-analyst": [
    "offer.technicalViability",
    "offer.technical",
    "offer.apu",
  ],
  "buyer-advocate": ["offer.buyerReview"],
  "bidder-advocate": ["offer.bidderReview"],
  user: [
    "tender.requirement",
    "tender.previousTender",
    "tender.general",
    "tender.items",
    "tender.sources",
    "tender.costing",
    "tender.procedure",
    "tender.schedule",
    "tender.budget",
    "tender.requisites",
    "tender.criteria",
    "tender.bases",
    "tender.annexes",
    "tender.technicalOffer",
    "tender.approvals",
    "tender.publish",
    "offer.annexes",
    "offer.technical",
    "offer.apu",
    "offer.economic",
    "offer.doubts",
    "offer.submit",
  ],
} as const satisfies Record<Writer, readonly Scope[]>;

export function canWrite(writer: Writer, scope: Scope): boolean {
  const allowed: readonly Scope[] = scopes[writer];

  return allowed.includes(scope);
}
