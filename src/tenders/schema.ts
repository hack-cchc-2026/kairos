import { z } from "zod";
import { citation } from "../shared/contracts";
import type { TenderPart } from "../shared/writers";
import {
  mandatoryAnalysisAboveUtm,
  mandatoryAnalysisArticle,
  procedureArticle,
} from "./norm";

// An id is a key in offer documents, so it cannot name an Object property.
export const id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
  .refine((value) => !(value in Object.prototype), "Id reservado.");
export const text = z.string().normalize("NFC").trim().min(1).max(20000);
export const money = z.number().int().nonnegative();
export const day = z.iso.date();
export const instant = z.iso.datetime({ offset: true });
export const datumPath = z
  .string()
  .regex(/^(requirement|previousTender|general|items)(\.[A-Za-z0-9]+)+$/);

export const buyerRoles = [
  "procurement",
  "requester",
  "legal",
  "finance",
  "internal-control",
  "authority",
] as const;

export const PENDING_REASON_MAX = 500;

// Pendiente: a missing datum stands in place of its value, with the role that must resolve it.
export const pendingOf = <R extends z.ZodType<string>>(role: R) =>
  z.strictObject({
    pending: z.strictObject({
      role,
      reason: z.string().trim().min(1).max(PENDING_REASON_MAX),
    }),
  });

export const buyerPending = pendingOf(z.enum(buyerRoles));

function bounded(reason: string) {
  if (reason.length <= PENDING_REASON_MAX) return reason;

  return (
    reason.slice(0, PENDING_REASON_MAX - 1).replace(/[\uD800-\uDBFF]$/, "") +
    "…"
  );
}

export const pendingFor = (
  role: (typeof buyerRoles)[number],
  reason: string,
): z.infer<typeof buyerPending> => ({
  pending: { role, reason: bounded(reason) },
});

export const orPending = <T extends z.ZodType>(value: T) =>
  z.union([value, buyerPending]);

export const uniqueIds = <T extends z.ZodType<{ id: string }>>(item: T) =>
  z.array(item).superRefine((items, ctx) => {
    const seen = new Set<string>();

    items.forEach((entry, index) => {
      if (seen.has(entry.id))
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "Id repetido: " + entry.id + ".",
        });

      seen.add(entry.id);
    });
  });

const label = z.string().trim().min(1).max(160);
export const specification = z.strictObject({
  family: label,
  specification: label,
  unit: label,
  scope: label,
  conditions: label,
});
export const supplyKind = z.enum(["material", "labor", "equipment"]);
const rate = z.number().positive();
const use = z.strictObject({
  itemId: id,
  kind: supplyKind,
  rate: rate.optional(),
});
const recipe = z.strictObject({
  id,
  description: text,
  unit: label,
  overheadPct: z.number().min(0).max(100),
  profitPct: z.number().min(0).max(100),
});
const recipes = uniqueIds(recipe).min(1).max(100).optional();
export const priceRequest = specification.extend({ id, use: use.optional() });
const quote = specification.extend({
  amount: money.positive(),
  usage: z
    .strictObject({
      description: text,
      unit: label,
      consumed: rate,
      output: rate,
    })
    .optional(),
});
export const priorOffer = z.strictObject({
  process: label,
  bidder: label,
  date: day,
  quotes: z.array(quote).max(200),
});
export const webReference = quote.omit({ usage: true }).extend({
  source: z.strictObject({
    kind: z.literal("web"),
    url: z.httpUrl(),
    date: day,
  }),
});
const reference = z.union([
  webReference,
  quote.extend({
    source: z.strictObject({
      kind: z.literal("offer"),
      bidder: label,
      file: text,
      attachmentId: text,
      page: z.int().positive(),
      date: day,
    }),
  }),
]);
const reviewer = z.strictObject({ by: text, on: day });
const budgetScope = uniqueIds(
  z.strictObject({
    id,
    description: text,
    unit: text,
    quantity: rate,
    specifications: text.optional(),
  }),
)
  .min(1)
  .optional();
export const pricePlan = z
  .strictObject({
    process: label,
    recipes,
    budgetScope,
    authorized: z.array(z.strictObject({ file: text, bidder: label })).max(100),
    supplies: uniqueIds(priceRequest).min(1).max(100),
  })
  .refine((plan) => {
    const declared = new Set(plan.recipes?.map((recipe) => recipe.id));
    const used = new Set(
      plan.supplies.flatMap((line) => (line.use ? [line.use.itemId] : [])),
    );
    return (
      declared.size === used.size && [...used].every((id) => declared.has(id))
    );
  }, "Cada Insumo del APU requiere una Partida y cada Partida de la pauta requiere Insumos.");
export const priceStudy = z.strictObject({
  process: label,
  recipes,
  budgetScope,
  manifest: text,
  lines: z.array(
    priceRequest.extend({
      included: z.array(reference),
      excluded: z.array(z.strictObject({ quote: reference, reason: label })),
      mean: money.nullable(),
      yieldReview: orPending(reviewer.extend({ value: rate })).optional(),
      review: orPending(reviewer.extend({ value: money.positive() })),
    }),
  ),
});

export const priceSource = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("web"), url: z.url(), retrievedOn: day }),
  z.strictObject({ kind: z.literal("user"), correctedOn: day }),
]);

// APU: Insumos with yield per unit of the Partida, plus gastos generales and utilidad.
const apuWithSource = <P extends z.ZodType, S extends z.ZodType>(
  pendingMark: P,
  source: S,
) =>
  z.strictObject({
    supplies: z
      .array(
        z.strictObject({
          kind: supplyKind,
          description: text,
          unit: text,
          yield: z.number().positive(),
          price: z.union([
            z.strictObject({ amount: money, source }),
            pendingMark,
          ]),
        }),
      )
      .min(1),
    overheadPct: z.number().min(0).max(100),
    profitPct: z.number().min(0).max(100),
  });

export const apuOf = <P extends z.ZodType>(pendingMark: P) =>
  apuWithSource(pendingMark, priceSource);
const buyerApu = apuWithSource(
  buyerPending,
  z.union([
    priceSource,
    z.strictObject({ kind: z.literal("comparison"), lineId: id }),
  ]),
);

const stated = z.strictObject({
  title: text,
  text,
  confirmed: orPending(z.literal(true)),
});

const origin = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("requirement"),
    stated: stated.optional(),
  }),
  z.strictObject({
    kind: z.literal("previous-tender"),
    citation: citation.optional(),
    repealed: z
      .strictObject({ cited: text, article: orPending(text) })
      .optional(),
    stated: stated.optional(),
  }),
  z.strictObject({ kind: z.literal("regulation"), article: text }),
]);

export const structuredRefs = [
  "items",
  "schedule",
  "general.contract.durationMonths",
  "budget.available",
] as const;

export type StructuredRef = (typeof structuredRefs)[number];

const clause = z.strictObject({
  id,
  title: text,
  text: orPending(text),
  origin,
  refersTo: z.enum(structuredRefs).optional(),
});

export const placeKinds = [
  "technical-section",
  "annex",
  "annex-field",
] as const;

export const placeRef = z.strictObject({ kind: z.enum(placeKinds), id });

export type PlaceRef = z.infer<typeof placeRef>;

const previousClause = z.strictObject({
  title: orPending(text),
  text: orPending(text),
});

const scalarField = z.strictObject({
  id,
  label: text,
  type: z.enum(["text", "number", "money", "date", "boolean"]),
  required: z.boolean(),
  criterionId: id.optional(),
});

const tableField = z.strictObject({
  id,
  label: text,
  type: z.literal("table"),
  required: z.boolean(),
  criterionId: id.optional(),
  columns: uniqueIds(scalarField).min(1),
});

const field = z.discriminatedUnion("type", [scalarField, tableField]);

export type ScalarField = z.infer<typeof scalarField>;
export type AnnexField = z.infer<typeof field>;

const annex = z.strictObject({
  id,
  title: text,
  fields: uniqueIds(field).min(1),
});

const procedureType = z.enum(["L1", "LE", "LP", "LQ", "LR"]);

type TieredOrPending =
  | { utm: number; type: z.infer<typeof procedureType>; article: string }
  | { utm: z.infer<typeof buyerPending> };

const tieredProcedure = z
  .strictObject({
    utm: orPending(z.number().positive()),
    utmValue: z.number().int().positive().optional(),
    type: procedureType.optional(),
    article: text.optional(),
    awardLines: z.literal(1).optional(),
    mandatoryAnalysis: orPending(z.boolean()).optional(),
  })
  .refine(
    (procedure): procedure is typeof procedure & TieredOrPending =>
      buyerPending.safeParse(procedure.utm).success ||
      (procedure.type !== undefined && procedure.article !== undefined),
    "Un monto en UTM lleva su tipo y su artículo.",
  );

const procedure: z.ZodType<
  Readonly<z.output<typeof tieredProcedure>>,
  z.input<typeof tieredProcedure>
> = tieredProcedure;

export const tenderParts = {
  requirement: z.strictObject({
    objective: orPending(text),
    scope: orPending(text),
    exclusions: orPending(z.array(text)),
  }),
  previousTender: z.strictObject({
    code: text,
    publishedOn: orPending(day),
    closedOn: orPending(day).optional(),
    awardedOn: orPending(day),
    estimatedAmount: orPending(money),
    awardedAmount: orPending(money),
    unitAmounts: orPending(money),
    bidders: orPending(z.number().int().nonnegative()),
    forumQuestions: z.array(text),
    background: z.array(
      z.strictObject({
        code: text,
        outcome: z.enum(["awarded", "revoked", "deserted"]),
        bidders: z.number().int().nonnegative().optional(),
      }),
    ),
    bases: z
      .strictObject({
        technical: z.array(previousClause).optional(),
        administrative: z.array(previousClause).optional(),
      })
      .optional(),
    annexes: z.array(z.strictObject({ title: text })).optional(),
    criteria: z
      .array(
        z.strictObject({
          name: orPending(text),
          weight: orPending(z.number().positive().max(100)),
        }),
      )
      .optional(),
    schedule: z
      .strictObject({
        questionsEnd: day.optional(),
        answersPublication: day.optional(),
        closing: day.optional(),
        opening: day.optional(),
        award: day.optional(),
      })
      .optional(),
  }),
  general: z.strictObject({
    name: orPending(text),
    description: text,
    currency: z.literal("CLP"),
    openingStages: z.union([z.literal(1), z.literal(2)]),
    buyer: z.strictObject({
      name: text,
      unit: text,
      region: text,
      contact: text,
    }),
    contract: z.strictObject({
      durationMonths: orPending(z.number().int().positive()),
      paymentTerms: text,
      subcontracting: z.boolean(),
    }),
    categories: z.array(text),
  }),
  items: uniqueIds(
    z.strictObject({
      id,
      description: orPending(text),
      unit: orPending(text),
      quantity: orPending(z.number().positive()),
      specifications: text.optional(),
    }),
  ),
  sources: z.record(datumPath, citation),
  costing: z.strictObject({
    study: priceStudy.optional(),
    apu: z.record(id, buyerApu),
    referenceBudget: orPending(money),
  }),
  procedure,
  schedule: z.strictObject({
    publication: orPending(instant),
    questionsStart: orPending(instant),
    questionsEnd: orPending(instant),
    answersPublication: orPending(instant),
    closing: orPending(instant),
    opening: orPending(instant),
    award: orPending(instant),
    siteVisit: orPending(instant).optional(),
  }),
  budget: z.strictObject({ available: orPending(money) }),
  requisites: uniqueIds(
    z.strictObject({
      id,
      stage: z.enum(["offer", "contract"]),
      category: z.enum(["administrative", "technical", "economic"]),
      description: text,
    }),
  ),
  criteria: z.strictObject({
    items: uniqueIds(
      z.strictObject({
        id,
        name: text,
        weight: z.number().min(0.01).max(100).multipleOf(0.01),
        formula: orPending(text),
        description: text.optional(),
        sources: z.array(z.union([placeRef, id])).optional(),
      }),
    ),
    tieBreak: orPending(text).optional(),
  }),
  bases: z.strictObject({
    technical: uniqueIds(clause),
    administrative: uniqueIds(clause),
  }),
  annexes: uniqueIds(annex),
  technicalOffer: uniqueIds(
    z.strictObject({
      id,
      title: text,
      criterionId: id,
      guidance: text.optional(),
    }),
  ),
  findings: uniqueIds(
    z.strictObject({
      id,
      severity: z.enum(["blocking", "warning"]),
      description: text,
      citations: z.array(z.strictObject({ path: text, quote: text })),
      article: text.optional(),
      role: z.enum(buyerRoles).optional(),
    }),
  ),
  approvals: z.array(
    z.strictObject({
      role: z.enum(buyerRoles),
      status: z.enum(["requested", "approved", "objected"]),
      note: text.optional(),
    }),
  ),
} satisfies Record<TenderPart, z.ZodType>;

export const TENDER_SCHEMA_VERSION = 1;

export const tenderStatuses = ["draft", "published"] as const;

export type TenderStatus = (typeof tenderStatuses)[number];

export const tenderDocument = z.strictObject(tenderParts).partial();

export type TenderDocument = z.infer<typeof tenderDocument>;

export const tenderWriteParts = {
  ...tenderParts,
  procedure: tenderParts.procedure
    .refine(
      (procedure) =>
        buyerPending.safeParse(procedure.utm).success ||
        procedure.mandatoryAnalysis !== undefined,
      {
        path: ["mandatoryAnalysis"],
        message:
          "Un monto en UTM lleva si el análisis técnico y económico es obligatorio.",
      },
    )
    .refine(
      (procedure) =>
        buyerPending.safeParse(procedure.utm).success ||
        procedure.utmValue !== undefined,
      {
        path: ["utmValue"],
        message:
          "Un monto en UTM lleva el valor en pesos de la UTM con que se calculó.",
      },
    )
    .superRefine(({ type, article }, context) => {
      const cited = procedureArticle(type);

      if (type === undefined || article === undefined || article === cited)
        return;

      context.addIssue({
        code: "custom",
        path: ["article"],
        message:
          cited === undefined
            ? "La tabla de normas no da artículo para " +
              type +
              ". Recalcula el Tramo."
            : "El artículo de un " +
              type +
              " es el que da la tabla de normas: " +
              cited +
              ".",
      });
    })
    .refine(
      (procedure) => {
        const amount = z.number().safeParse(procedure.utm);

        return !(
          amount.success &&
          amount.data > mandatoryAnalysisAboveUtm &&
          procedure.mandatoryAnalysis === false
        );
      },
      {
        path: ["mandatoryAnalysis"],
        message:
          "Sobre " +
          new Intl.NumberFormat("es-CL").format(mandatoryAnalysisAboveUtm) +
          " UTM el análisis técnico y económico es obligatorio (" +
          mandatoryAnalysisArticle +
          ").",
      },
    ),
} satisfies Record<TenderPart, z.ZodType>;

const writeOf = <P extends TenderPart>(part: P) =>
  z.strictObject({ part: z.literal(part), value: tenderWriteParts[part] });

export const tenderWrite = z.discriminatedUnion("part", [
  writeOf("requirement"),
  writeOf("previousTender"),
  writeOf("general"),
  writeOf("items"),
  writeOf("sources"),
  writeOf("costing"),
  writeOf("procedure"),
  writeOf("schedule"),
  writeOf("budget"),
  writeOf("requisites"),
  writeOf("criteria"),
  writeOf("bases"),
  writeOf("annexes"),
  writeOf("technicalOffer"),
  writeOf("findings"),
  writeOf("approvals"),
]);

export type TenderWrite = z.infer<typeof tenderWrite>;

const publicProcedure = z.object({
  type: procedureType,
  article: text,
  awardLines: z.literal(1).optional(),
  mandatoryAnalysis: z.boolean().optional(),
});

// z.object strips the parts a supplier must never see (costing, findings, ...).
export const publicTenderSchema = z.object({
  general: tenderParts.general,
  items: tenderParts.items,
  procedure: publicProcedure,
  schedule: tenderParts.schedule,
  budget: tenderParts.budget,
  requisites: tenderParts.requisites,
  criteria: tenderParts.criteria,
  bases: tenderParts.bases,
  annexes: tenderParts.annexes,
  technicalOffer: tenderParts.technicalOffer,
});

export const publicParts = publicTenderSchema.keyof().options;

export type PublicTender = z.infer<typeof publicTenderSchema>;
