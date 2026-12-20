import { z } from "zod";
import { canWrite, type OfferPart, type Writer } from "../shared/writers";
import { findPending, Rejected, spanish, type Issue } from "../tenders/rules";
import { clp } from "./company";
import { economicLines, economicTotal } from "./pricing";
import type { AnnexField, PublicTender } from "../tenders/schema";
import {
  offerPartSchema,
  type OfferDocument,
  type OfferStatus,
  type OfferWrite,
} from "./schema";

type Offer = { status: OfferStatus; data: OfferDocument };

function formatIssues(part: OfferPart, error: z.ZodError): Issue[] {
  return error.issues.flatMap((issue) => {
    const path = [part, ...issue.path.map(String)];

    if (issue.code === "unrecognized_keys")
      return issue.keys.map((key) => ({
        path: [...path, key].join("."),
        message: "El campo " + key + " no existe en el formato publicado.",
      }));

    return [{ path: path.join("."), message: issue.message }];
  });
}

export function applyOfferWrite(
  current: Offer,
  tender: PublicTender,
  writer: Writer,
  write: OfferWrite,
): OfferDocument {
  if (!canWrite(writer, `offer.${write.part}`))
    throw new Rejected(403, writer + " no puede escribir " + write.part + ".", [
      { path: write.part, message: "Parte de otro escritor." },
    ]);

  if (current.status === "submitted")
    throw new Rejected(409, "La oferta enviada no se puede editar.");

  const format = offerPartSchema(write.part, tender).safeParse(write.value, {
    error: spanish,
  });

  if (!format.success)
    throw new Rejected(
      422,
      "La oferta no respeta el formato publicado.",
      formatIssues(write.part, format.error),
    );

  return { ...current.data, [write.part]: write.value };
}

const missing = (path: string, label: string) => [
  { path, message: "Falta " + label + "." },
];

type AnnexValue = NonNullable<OfferDocument["annexes"]>[string][string];

function rowIssues(path: string, field: AnnexField, value: AnnexValue) {
  if (field.type !== "table" || !Array.isArray(value)) return [];

  return value.flatMap((row, index) =>
    field.columns.flatMap((column) =>
      column.required && row[column.id] === undefined
        ? missing(`${path}.${index}.${column.id}`, column.label)
        : [],
    ),
  );
}

function fieldIssues(
  path: string,
  field: AnnexField,
  value: AnnexValue | undefined,
): Issue[] {
  if (value === undefined || (Array.isArray(value) && value.length === 0))
    return field.required ? missing(path, field.label) : [];

  return rowIssues(path, field, value);
}

function annexIssues(data: OfferDocument, tender: PublicTender): Issue[] {
  return tender.annexes.flatMap((annex) =>
    annex.fields.flatMap((field) =>
      fieldIssues(
        `annexes.${annex.id}.${field.id}`,
        field,
        data.annexes?.[annex.id]?.[field.id],
      ),
    ),
  );
}

// An Anexo money field scored by a Criterio carries the offer's price, so it
// must equal the total of the oferta económica (ADR 0024).
function totalIssues(data: OfferDocument, tender: PublicTender): Issue[] {
  const total = economicTotal(economicLines(tender, data));

  if (total === null) return [];

  const fields = tender.annexes.flatMap((annex) =>
    annex.fields
      .filter((field) => field.type === "money" && field.criterionId)
      .map((field) => ({ annex: annex.id, field: field.id })),
  );

  return fields.flatMap(({ annex, field }) => {
    const value = data.annexes?.[annex]?.[field];

    return typeof value === "number" && value !== total
      ? [
          {
            path: `annexes.${annex}.${field}`,
            message:
              "No coincide con el total de la oferta económica: " +
              clp(total) +
              ".",
          },
        ]
      : [];
  });
}

type Item = PublicTender["items"][number];

// A Partida is priced, and its price has the APU behind it (ADR 0012).
function priceIssues(item: Item, data: OfferDocument): Issue[] {
  if (data.economic?.[item.id] === undefined)
    return missing("economic." + item.id, "el precio de " + item.description);

  return data.apu?.[item.id]
    ? []
    : [
        {
          path: "apu." + item.id,
          message: "Falta el APU de esta Partida: pídele a Bob que lo prepare.",
        },
      ];
}

export function submitIssues(
  data: OfferDocument,
  tender: PublicTender,
): Issue[] {
  const parts = (["annexes", "technical", "economic"] as const).flatMap(
    (part) => (data[part] ? [] : missing(part, part)),
  );
  const sections = tender.technicalOffer.flatMap((section) =>
    data.technical?.[section.id] === undefined
      ? missing("technical." + section.id, section.title)
      : [],
  );
  const prices = tender.items.flatMap((item) => priceIssues(item, data));

  return [
    ...parts,
    ...annexIssues(data, tender),
    ...sections,
    ...prices,
    ...totalIssues(data, tender),
    ...findPending(data),
  ];
}

const reviewLabels = {
  buyerReview: "del comité evaluador",
  bidderReview: "de la empresa",
};
export const reviewParts = ["buyerReview", "bidderReview"] as const;
export type Revision = { revision: number; contentRevision: number };
function freshness(
  data: OfferDocument,
  at: Revision,
  part: (typeof reviewParts)[number],
): Issue[] {
  const report = data[part];
  const name = "la revisión adversarial " + reviewLabels[part];
  if (!report) return missing(part, name);
  if (report.revision < at.contentRevision || report.revision > at.revision)
    return [
      {
        path: part,
        message: "Está vencida " + name + ". Pide a Bob que la repita.",
      },
    ];
  return [];
}

function acceptance(data: OfferDocument, ids: string[]): Issue[] {
  const expected = new Set<string>();
  const accepted = new Set(ids);
  const issues: Issue[] = [];
  for (const finding of data.buyerReview?.findings ?? []) {
    if (finding.severity !== "admissibility") continue;
    expected.add(finding.id);
    if (!accepted.has(finding.id))
      issues.push({
        path: "buyerReview." + finding.id,
        message: "Reconoce el Hallazgo: " + finding.description,
      });
  }
  if (accepted.size !== ids.length || ids.some((id) => !expected.has(id)))
    issues.push({
      path: "acknowledgedIds",
      message: "Reconoce solo los Hallazgos de admisibilidad vigentes.",
    });
  return issues;
}

export function sendIssues(
  data: OfferDocument,
  tender: PublicTender,
  at: Revision,
  ids: string[] = [],
): Issue[] {
  const buyer = freshness(data, at, "buyerReview");
  return [
    ...submitIssues(data, tender),
    ...buyer,
    ...freshness(data, at, "bidderReview"),
    ...(!buyer.length ? acceptance(data, ids) : []),
  ];
}

export function checkSubmit(
  current: Offer & Revision,
  tender: PublicTender,
  actor: Writer,
  ids: string[] = [],
) {
  if (!canWrite(actor, "offer.submit"))
    throw new Rejected(403, actor + " no puede enviar la oferta.");

  if (current.status === "submitted")
    throw new Rejected(409, "La oferta ya fue enviada.");

  const issues = sendIssues(current.data, tender, current, ids);

  if (issues.length > 0)
    throw new Rejected(422, "La oferta no se puede enviar.", issues);
}

export function nextCopyRevision(
  status: OfferStatus,
  current: number,
  baseRevision: number,
) {
  if (status === "submitted")
    throw new Rejected(409, "La oferta ya fue enviada. Su copia no cambia.");

  if (baseRevision !== current)
    throw new Rejected(
      409,
      "La copia cambió desde que la abriste. Copia lo que escribiste y recarga para ver la versión guardada.",
    );

  return current + 1;
}
