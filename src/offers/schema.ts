import { z } from "zod";
import type { OfferPart } from "../shared/writers";
import {
  day,
  id,
  money,
  pendingOf,
  priceSource,
  supplyKind,
  text,
  uniqueIds,
  type AnnexField,
  type PublicTender,
  type ScalarField,
} from "../tenders/schema";

const pending = pendingOf(z.literal("bidder"));

const orPending = <T extends z.ZodType>(value: T) => z.union([value, pending]);

const scalarValues = {
  text,
  number: z.number(),
  money,
  date: day,
  boolean: z.boolean(),
} satisfies Record<ScalarField["type"], z.ZodType>;

const anyScalar = orPending(z.union([text, z.number(), z.boolean()]));

const percent = z.number().min(0).max(100);

// The structure of a Partida's APU, by technical-analyst: each Insumo with the
// id its price refers to, its kind, unit and yield per unit of the Partida.
export const apuStructure = z.strictObject({
  supplies: uniqueIds(
    z.strictObject({
      id,
      kind: supplyKind,
      description: text,
      unit: text,
      yield: z.number().positive(),
      // What one unit of the Insumo carries, such as 10 m³ per viaje, so the
      // forecast reads the volume it moves (ADR 0058).
      load: z
        .strictObject({ amount: z.number().positive(), unit: text })
        .optional(),
    }),
  )
    .min(1)
    .max(20),
});

// The price of one Insumo keeps the kind and unit it was priced for, so it
// stops counting once the structure changes either (ADR 0033).
export const supplyPrice = z.union([
  z.strictObject({
    kind: supplyKind,
    unit: text,
    amount: money,
    source: priceSource,
  }),
  pending,
]);

// The Oferta económica of a Partida, by financial-analyst: each Insumo's price,
// the gastos generales and the utilidad. The unit price stays pending until the
// person confirms it.
const priced = z.strictObject({
  unitPrice: orPending(money),
  prices: z.record(id, supplyPrice).optional(),
  overheadPct: percent.optional(),
  profitPct: percent.optional(),
});

export const recommendations = [
  "participate",
  "participate-with-pending",
  "decline",
] as const;
export const verdicts = [
  "viable",
  "viable-with-pending",
  "not-viable",
] as const;
export const checkStatuses = ["met", "pending", "unmet"] as const;

const fact = z.strictObject({ path: text, quote: text });

// One check of the Viabilidad: the published datum or Requisito, and the Ficha de
// empresa fact that answers it. The fact is null when the Ficha does not hold it.
export const viabilityCheck = z.strictObject({
  status: z.enum(checkStatuses),
  tender: fact,
  company: fact.nullable(),
});

export type ViabilityCheck = z.infer<typeof viabilityCheck>;

// One area of the Viabilidad, written by that area's analyst. Code sets the
// verdict and the citations; the analyst drafts the reason.
export const viabilityArea = z.strictObject({
  verdict: z.enum(verdicts),
  reason: text,
  citations: z.array(viabilityCheck).min(1),
});

const finding = z.strictObject({
  id,
  severity: z.enum(["admissibility", "warning"]),
  description: text,
  evidence: z
    .array(z.strictObject({ path: text, quote: z.string().min(1) }))
    .min(1),
});
export const review = z.strictObject({
  revision: z.int().nonnegative(),
  findings: uniqueIds(finding).max(30),
});
export type Review = z.infer<typeof review>;

// Format-bound parts (annexes, technical, apu, economic) take a loose shape here;
// applyOfferWrite checks them again against the published tender.
export const offerParts = {
  legalViability: viabilityArea,
  economicViability: viabilityArea,
  technicalViability: viabilityArea,
  annexes: z.record(
    id,
    z.record(id, z.union([anyScalar, z.array(z.record(id, anyScalar))])),
  ),
  technical: z.record(id, orPending(text)),
  apu: z.record(id, apuStructure),
  economic: z.record(id, priced),
  doubts: z.array(text),
  buyerReview: review,
  bidderReview: review.extend({
    findings: uniqueIds(finding.extend({ severity: z.literal("warning") })).max(
      30,
    ),
  }),
} satisfies Record<OfferPart, z.ZodType>;

export const OFFER_SCHEMA_VERSION = 4;

export const offerStatuses = ["draft", "submitted"] as const;

export type OfferStatus = (typeof offerStatuses)[number];

export const offerDocument = z.strictObject(offerParts).partial();

export type OfferDocument = z.infer<typeof offerDocument>;

const writeOf = <P extends OfferPart>(part: P) =>
  z.strictObject({ part: z.literal(part), value: offerParts[part] });

export const offerWrite = z.discriminatedUnion("part", [
  writeOf("legalViability"),
  writeOf("economicViability"),
  writeOf("technicalViability"),
  writeOf("annexes"),
  writeOf("technical"),
  writeOf("apu"),
  writeOf("economic"),
  writeOf("doubts"),
]);

export type OfferWrite = z.infer<typeof offerWrite>;

// A save of the person names the revision it was made from (ADR 0023).
export const offerEdit = z.strictObject({
  baseRevision: z.int().nonnegative(),
  write: offerWrite,
});

export type OfferEdit = z.infer<typeof offerEdit>;

// Sending names the revision the person read, so what goes is what they saw.
export const offerSend = z.strictObject({
  acknowledgedIds: z
    .array(id)
    .max(30)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
  baseRevision: z.int().nonnegative(),
});

export type OfferSend = z.infer<typeof offerSend>;

const shapeOf = <T extends { id: string }>(
  entries: T[],
  schema: (entry: T) => z.ZodType,
) =>
  z.strictObject(
    Object.fromEntries(
      entries.map((entry) => [entry.id, schema(entry).optional()]),
    ),
  );

const valueOf = (field: ScalarField) => orPending(scalarValues[field.type]);

// A table with no rows yet can wait as a whole Pendiente.
const fieldValue = (field: AnnexField) =>
  field.type === "table"
    ? orPending(z.array(shapeOf(field.columns, valueOf)))
    : valueOf(field);

const formats = {
  legalViability: () => offerParts.legalViability,
  economicViability: () => offerParts.economicViability,
  technicalViability: () => offerParts.technicalViability,
  annexes: (tender) =>
    shapeOf(tender.annexes, (annex) => shapeOf(annex.fields, fieldValue)),
  technical: (tender) => shapeOf(tender.technicalOffer, () => orPending(text)),
  apu: (tender) => shapeOf(tender.items, () => apuStructure),
  economic: (tender) => shapeOf(tender.items, () => priced),
  doubts: () => offerParts.doubts,
  buyerReview: () => offerParts.buyerReview,
  bidderReview: () => offerParts.bidderReview,
} satisfies Record<OfferPart, (tender: PublicTender) => z.ZodType>;

export function offerPartSchema(part: OfferPart, tender: PublicTender) {
  return formats[part](tender);
}
