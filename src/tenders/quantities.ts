import { z } from "zod";
import { citation } from "../shared/contracts";
import { id, text, type TenderDocument } from "./schema";
import type { Need } from "./history";
import { isPending } from "./costing";

const amount = z.number().positive();
const row = z.strictObject({
  index: z.int().nonnegative(),
  id,
  description: text,
  unit: text,
  source: citation.strict(),
  quantity: amount.nullable(),
});
export const correction = row.extend({ quantity: amount });
export const quantityEdit = z.strictObject({ row, quantity: amount });
export type QuantityEdit = z.infer<typeof quantityEdit>;
export type QuantityRow = z.infer<typeof row>;

export function quantityRows(data: TenderDocument): QuantityRow[] {
  return (data.items ?? []).flatMap((item, index) => {
    const source = data.sources?.["items." + index + ".description"];
    if (!source || !/^Partida p\d+:/iu.test(source.quote)) return [];
    const parsed = row.safeParse({
      index,
      id: item.id,
      description: item.description,
      unit: item.unit,
      source,
      quantity: isPending(item.quantity) ? null : item.quantity,
    });
    return parsed.success ? [parsed.data] : [];
  });
}

export function correctedItems(
  data: TenderDocument,
  need: Need,
  edit: QuantityEdit,
) {
  const { row, quantity } = edit;
  const items = (data.items ?? []).map((item, index) =>
    index === row.index ? { ...item, quantity } : item,
  );
  const sources = { ...data.sources };
  // A buyer's correction is not a quote from the document.
  delete sources["items." + row.index + ".quantity"];
  const kept = (need.corrections ?? []).filter(
    (entry) => entry.index !== row.index,
  );
  return {
    items,
    sources,
    need: { ...need, corrections: [...kept, { ...row, quantity }] },
  };
}

export function preservesQuantities(data: TenderDocument, need: Need) {
  const rows = quantityRows(data);
  return (
    need.corrections?.every((edit) => {
      const current = rows.find((row) => row.index === edit.index);
      return (
        current &&
        current.quantity === edit.quantity &&
        current.source.attachmentId === edit.source.attachmentId &&
        current.unit === edit.unit &&
        current.description === edit.description
      );
    }) ?? true
  );
}

export type QuantityTotal = {
  unit: string;
  total: number;
  rows: number;
  unread: number;
};

// Rows of different units never add up: metres and square metres stay apart.
export function quantityTotals(rows: QuantityRow[]): QuantityTotal[] {
  const totals = new Map<string, QuantityTotal>();
  for (const { unit, quantity } of rows) {
    const entry = totals.get(unit) ?? { unit, total: 0, rows: 0, unread: 0 };
    if (quantity === null) entry.unread += 1;
    else {
      entry.total = Math.round((entry.total + quantity) * 1000) / 1000;
      entry.rows += 1;
    }
    totals.set(unit, entry);
  }
  return [...totals.values()];
}

export type StatedPage = {
  id: string;
  name: string;
  page: number;
  text: string;
};

export type QuantityCheck = {
  unit: string;
  stated: number;
  rows: number;
  difference: number;
  source: { attachmentId: string; name: string; page: number; quote: string };
  question: string;
};

const measure =
  /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s*(m²|m2|m)(?![\p{L}\d²])/gu;

// Totals stated in prose, such as "4.110 m de cauces en total". Only a
// sentence that says it is a total counts; a single Partida's length does not.
function statedTotals(pages: StatedPage[]) {
  return pages.flatMap((page) =>
    page.text
      .split(/(?<=[.;])\s+|\n+/u)
      .filter((sentence) => /\btotal/iu.test(sentence))
      .flatMap((sentence) =>
        [...sentence.matchAll(measure)].map(([, whole, decimals, unit]) => ({
          unit: unit === "m2" ? "m²" : unit,
          total: Number(whole.replaceAll(".", "") + "." + (decimals ?? "0")),
          source: {
            attachmentId: page.id,
            name: page.name,
            page: page.page,
            quote: sentence.trim().replace(/[.;]$/u, ""),
          },
        })),
      ),
  );
}

// C1: contrasts the stated total with the rows of the same unit. The
// difference is reported for the mandante to clarify, never spread over the
// Partidas. A unit with an unread row has no reliable sum yet.
export function quantityChecks(
  rows: QuantityRow[],
  pages: StatedPage[],
): QuantityCheck[] {
  const stated = statedTotals(pages);
  return quantityTotals(rows).flatMap((total) => {
    const found = stated.find((entry) => entry.unit === total.unit);
    if (!found || total.unread > 0 || total.rows === 0) return [];
    const difference = Math.round((total.total - found.total) * 1000) / 1000;
    if (difference === 0) return [];
    const format = (value: number) =>
      new Intl.NumberFormat("es-CL", { maximumFractionDigits: 3 }).format(
        value,
      ) +
      " " +
      total.unit;
    return [
      {
        unit: total.unit,
        stated: found.total,
        rows: total.total,
        difference,
        source: found.source,
        question:
          "El texto indica " +
          format(found.total) +
          " y las Partidas suman " +
          format(total.total) +
          ": hay " +
          format(Math.abs(difference)) +
          " de diferencia. ¿Qué cantidad corresponde a cada Partida?",
      },
    ];
  });
}
