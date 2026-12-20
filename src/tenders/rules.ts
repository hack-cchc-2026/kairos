import { amountIssues } from "./amount";
import { z } from "zod";
import { Problem } from "../server/files";
import { canWrite, type Writer } from "../shared/writers";
import { costingOf, isPending } from "./costing";
import { minimumTermArticle, procedureTiers } from "./norm";
import { chileDay, chileMonth, tierAt, utmAt } from "./planning";
import { reviewTender } from "./review";
import {
  pendingOf,
  publicParts,
  publicTenderSchema,
  tenderWriteParts,
  type PublicTender,
  type TenderDocument,
  type TenderStatus,
  type TenderWrite,
} from "./schema";
import { figureIssues } from "./figures";
import { referralIssues, referred } from "./referrals";
import { sourceIssues } from "./sources";

export type Issue = { path: string; message: string };

export const spanish = z.locales.es().localeError;

export class Rejected extends Problem {
  constructor(
    status: number,
    message: string,
    readonly issues: Issue[] = [],
  ) {
    super(status, message);
  }
}

const pendingMark = pendingOf(z.string());

const branch = z.union([
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

// The one generic walk: a parsed document is plain JSON, and a Pendiente can sit at any depth.
export function findPending(value: unknown, path: string[] = []): Issue[] {
  const mark = pendingMark.safeParse(value);

  if (mark.success)
    return [
      {
        path: path.join("."),
        message: "Dato pendiente: " + mark.data.pending.role + ".",
      },
    ];

  const node = branch.safeParse(value);

  if (!node.success) return [];

  return Object.entries(node.data).flatMap(([key, child]) =>
    findPending(child, [...path, key]),
  );
}

type Tender = { status: TenderStatus; data: TenderDocument };

const schemaIssues = (part: string, error: z.ZodError): Issue[] =>
  error.issues.map((issue) => ({
    path: [part, ...issue.path.map(String)].join("."),
    message: issue.message,
  }));

export function applyTenderWrite(
  current: Tender,
  writer: Writer,
  write: TenderWrite,
): TenderDocument {
  if (!canWrite(writer, `tender.${write.part}`))
    throw new Rejected(403, writer + " no puede escribir " + write.part + ".", [
      { path: write.part, message: "Parte de otro escritor." },
    ]);

  if (current.status === "published")
    throw new Rejected(409, "La licitación publicada no se puede editar.");

  // A typed caller skips the request parse; a value the schema refuses would be
  // stored and then fail every later read of the draft.
  const schema: z.ZodType = tenderWriteParts[write.part];
  const parsed = schema.safeParse(write.value, { error: spanish });

  if (!parsed.success)
    throw new Rejected(
      422,
      "La licitación no respeta su esquema.",
      schemaIssues(write.part, parsed.error),
    );

  return { ...current.data, [write.part]: parsed.data };
}

const staleTier = {
  path: "procedure",
  message:
    "El Tramo no corresponde al Presupuesto referencial. Recalcula el Tramo y el Cronograma.",
};

type Procedure = NonNullable<TenderDocument["procedure"]>;

const pesosFormat = new Intl.NumberFormat("es-CL");

const recalculate = " Recalcula el costeo, el Tramo y el Cronograma.";

function costingIssues({ items, costing }: TenderDocument): Issue[] {
  if (!items || !costing || isPending(costing.referenceBudget)) return [];

  const derived = costingOf(items, costing.apu).referenceBudget;

  if (derived === costing.referenceBudget) return [];

  return [
    {
      path: "costing.referenceBudget",
      message: isPending(derived)
        ? "El costeo está incompleto: " + derived.pending.reason + recalculate
        : "El Presupuesto referencial no corresponde a las Partidas y sus APU, que suman CLP " +
          pesosFormat.format(derived) +
          "." +
          recalculate,
    },
  ];
}

function tierIssues(
  procedure: Procedure,
  costing: TenderDocument["costing"],
  now: Date,
): Issue[] {
  const budget = costing?.referenceBudget;

  if (isPending(procedure.utm) || isPending(budget)) return [];

  const utm = utmAt(now);

  if (isPending(utm))
    return [{ path: "procedure.utmValue", message: utm.pending.reason }];

  if (procedure.utmValue !== utm)
    return [
      {
        path: "procedure.utmValue",
        message:
          "El Tramo no usa la UTM de " +
          chileMonth(now) +
          ", que el SII fija en CLP " +
          pesosFormat.format(utm) +
          ". Recalcula el Tramo y el Cronograma.",
      },
    ];

  const tier =
    budget === undefined ? undefined : tierAt({ pesos: budget, utm });

  return tier?.utm === procedure.utm && tier.type === procedure.type
    ? []
    : [staleTier];
}

function procedureIssues(data: TenderDocument, now: Date): Issue[] {
  const { procedure } = data;

  if (!procedure) return [];

  const rewritten = tenderWriteParts.procedure.safeParse(procedure, {
    error: spanish,
  });

  if (!rewritten.success) return schemaIssues("procedure", rewritten.error);

  return tierIssues(procedure, data.costing, now);
}

function termIssues(
  procedure: TenderDocument["procedure"],
  schedule: TenderDocument["schedule"],
  now: Date,
): Issue[] {
  const tier = procedureTiers.find(
    (candidate) => candidate.type === procedure?.type,
  );

  if (!tier || !schedule || isPending(schedule.closing)) return [];

  const days = chileDay(schedule.closing) - chileDay(now.toISOString());

  return days >= tier.minDays
    ? []
    : [
        {
          path: "schedule.closing",
          message:
            "El cierre queda a " +
            days +
            " días de la publicación y un " +
            tier.type +
            " exige al menos " +
            tier.minDays +
            " (" +
            minimumTermArticle +
            "). Recalcula el Cronograma.",
        },
      ];
}

const requiredParts = ["requirement", ...publicParts] as const;

// Every Anexo field and technical section scored by a Criterio names one the
// tender publishes, so the bidder knows what each answer is scored by.
function criterionLinks(data: TenderDocument): Issue[] {
  const published = new Set(data.criteria?.items.map((item) => item.id));
  const link = (path: string, criterionId: string | undefined) =>
    criterionId === undefined || published.has(criterionId)
      ? []
      : [
          {
            path: path + ".criterionId",
            message: "El Criterio " + criterionId + " no está publicado.",
          },
        ];

  return [
    ...(data.annexes ?? []).flatMap((annex, a) =>
      annex.fields.flatMap((field, f) =>
        link(`annexes.${a}.fields.${f}`, field.criterionId),
      ),
    ),
    ...(data.technicalOffer ?? []).flatMap((section, index) =>
      link("technicalOffer." + index, section.criterionId),
    ),
  ];
}

export function publishIssues(data: TenderDocument, now: Date): Issue[] {
  const missing = requiredParts.flatMap((part) =>
    data[part] ? [] : [{ path: part, message: "Falta " + part + "." }],
  );
  const partidas =
    data.items?.length === 0
      ? [{ path: "items", message: "Falta al menos una Partida." }]
      : [];
  const blocking = reviewTender(data, now).flatMap((finding) =>
    finding.severity === "blocking"
      ? [
          {
            path: "findings." + finding.id,
            message: "Hallazgo bloqueante: " + finding.description,
          },
        ]
      : [],
  );

  return [
    ...missing,
    ...partidas,
    ...findPending(data),
    ...costingIssues(data),
    ...procedureIssues(data, now),
    ...termIssues(data.procedure, data.schedule, now),
    ...blocking,
    ...sourceIssues(data),
    ...figureIssues(data),
    ...referralIssues(data),
    ...criterionLinks(data),
  ];
}

export function checkPublish(
  current: Tender & { confirmedAmount?: number },
  actor: Writer,
  now: Date,
  extraIssues: Issue[] = [],
) {
  if (!canWrite(actor, "tender.publish"))
    throw new Rejected(403, actor + " no puede publicar la licitación.");

  if (current.status === "published")
    throw new Rejected(409, "La licitación ya está publicada.");

  const issues = [
    ...publishIssues(current.data, now),
    ...amountIssues(current.data, current.confirmedAmount),
    ...extraIssues,
  ];

  if (issues.length > 0)
    throw new Rejected(422, "La licitación no se puede publicar.", issues);
}

export function publicTender(data: TenderDocument): PublicTender {
  const published = publicTenderSchema.parse(data);

  return { ...published, bases: referred(published.bases) };
}
