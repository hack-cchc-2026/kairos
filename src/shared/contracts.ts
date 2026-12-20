import { z } from "zod";
import type { TenderDocument, TenderStatus } from "../tenders/schema";
import { univerBody } from "./univer";
export const maxQuote = 500;
export const citation = z.object({
  attachmentId: z.string(),
  page: z.number().int().positive(),
  quote: z.string().trim().min(1).max(maxQuote),
});
export const draft = z.strictObject({
  title: z.string().trim().min(1).max(180),
  document: univerBody,
});
export const edit = draft.extend({ baseRevision: z.number().int().positive() });
export const event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("started"), messageId: z.string() }),
  z.object({ type: z.literal("activity"), label: z.string() }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({
    type: z.literal("failed"),
    message: z.string(),
    code: z.string().optional(),
  }),
  z.object({ type: z.literal("completed"), messageId: z.string() }),
]);
export type Update = z.infer<typeof event>;
export type Citation = z.infer<typeof citation>;
export type Source = Citation & { name: string };
export type Draft = z.infer<typeof draft>;
export type Artifact = Draft & {
  documentId: string;
  revision: number;
  author: "user" | "assistant";
  // ISO date the revision was stored.
  createdAt: string;
};
export type DocumentText = { id: string; name: string; pages: string[] };
export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources: Source[];
  // ISO date the message was stored.
  createdAt: string;
};
export type AmountReview = {
  conversationId: string;
  revision: number;
  guaranteeWarnings: import("../tenders/passages").Warning[];
  proposals: import("../tenders/proposals").Proposal[];
  tieBreak?: { saved: string | null; proposal: string };
  rubric?: {
    reason: string;
    sections: { id: string; title: string }[];
    criterionIndex?: number;
  };
  version: string;
  amount: number | null;
  confirmed: boolean;
  blockers: string[];
  blockerDetails?: { path: string; message: string }[];
  bases: TenderDocument["bases"];
  annexes: TenderDocument["annexes"];
};
// One stored change to a technical clause of the Bases.
export type TechnicalChange = {
  clauseId: string;
  revision: number;
  action: "propose" | "edit" | "reject" | "accept";
  writer: "user" | "bases-writer";
  previous: string;
  proposal: string | null;
  createdAt: string;
};
export type Ficha = {
  lastReview?: { blocking: number; warnings: number };
  actions?: import("../tenders/urgent-actions").UrgentAction[];
  quantityRows?: import("../tenders/quantities").QuantityRow[];
  quantityChecks?: import("../tenders/quantities").QuantityCheck[];
  review?: import("../tenders/repurchase").ReviewView;
  amountReview?: AmountReview;
  // Newest first. Publishing closes the technical review, not its record.
  technicalChanges?: TechnicalChange[];
  technicalConversation?: string;
  status: TenderStatus;
  data: Pick<
    TenderDocument,
    "requirement" | "previousTender" | "general" | "items" | "budget"
  >;
  sources: Record<string, Source>;
  pages: Record<string, string>;
  confirmed: string[];
};
export const isPdfName = (name: string) => /\.pdf$/i.test(name);
export const pageKey = (source: Pick<Citation, "attachmentId" | "page">) =>
  source.attachmentId + ":" + source.page;
export type PdfSource = {
  attachmentId: string;
  conversationId: string;
  localId: string;
};
export type Thread = {
  needRegistered?: boolean;
  previousTenderCode?: string;
  historicalAmounts?: { total: number; remaining: number };
  title: string;
  summary: string;
  messages: Message[];
  artifact: Artifact | null;
  files: {
    name: string;
    messageId: string;
    conversationId: string;
    originalId: string | null;
    pdfSource?: PdfSource;
    processed?: boolean;
    processing?: boolean;
    publishedTitle?: string | null;
    publishedSection?: "bases" | "annexes" | null;
  }[];
  status: string | null;
  tender: Ficha | null;
};

export const memorySettings = z
  .strictObject({
    enabled: z.boolean(),
    notes: z
      .string()
      .trim()
      .max(2000)
      .refine((value) => !value.includes("\0")),
  })
  .refine((value) => !value.enabled || value.notes.length > 0);
export type MemorySettings = z.infer<typeof memorySettings>;
