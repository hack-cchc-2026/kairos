import { z } from "zod";
import { costingOf, procurement } from "./costing";
import { PricingError, type Line, type Study } from "./reference-prices";
import type { TenderDocument } from "./schema";

type Recipe = NonNullable<Study["recipes"]>[number];
type Costing = NonNullable<TenderDocument["costing"]>;
type Supply = Costing["apu"][string]["supplies"][number];

function samePart(
  usage: { description: string; unit: string } | undefined,
  recipe: Recipe,
) {
  return (
    usage?.description === recipe.description && usage.unit === recipe.unit
  );
}
export function priorUse(line: Line, recipe: Recipe) {
  for (const quote of line.included) {
    if (!("usage" in quote)) continue;
    const { usage, source } = quote;
    if (usage && samePart(usage, recipe)) return { usage, source };
  }
}

export function consumption(line: Line, recipe: Recipe) {
  if (line.yieldReview && !("pending" in line.yieldReview))
    return line.yieldReview.value;
  return line.use?.rate ?? historicalRate(line, recipe);
}
function historicalRate(line: Line, recipe: Recipe) {
  const prior = priorUse(line, recipe);
  if (!prior) return;
  const value = prior.usage.consumed / prior.usage.output;
  return z.number().positive().safeParse(value).data;
}

function price(line: Line): Supply["price"] {
  if (!("pending" in line.review))
    return {
      amount: line.review.value,
      source: { kind: "user", correctedOn: line.review.on },
    };
  if (line.mean === null)
    return procurement("Falta el precio de " + line.id + ".");
  return { amount: line.mean, source: { kind: "comparison", lineId: line.id } };
}

function breakdown(recipe: Recipe, lines: Line[]) {
  const supplies: Supply[] = [];
  for (const line of lines) {
    if (!line.use) continue;
    const rate = consumption(line, recipe);
    if (rate === undefined) return;
    supplies.push({
      description: line.specification,
      kind: line.use.kind,
      unit: line.unit,
      yield: rate,
      price: price(line),
    });
  }
  if (!supplies.length) return;
  return {
    supplies,
    overheadPct: recipe.overheadPct,
    profitPct: recipe.profitPct,
  };
}

function applyRecipe(
  apu: Costing["apu"],
  items: NonNullable<TenderDocument["items"]>,
  recipe: Recipe,
  lines: Line[],
) {
  const item = items.find((i) => i.id === recipe.id);
  if (item?.description !== recipe.description || item.unit !== recipe.unit)
    throw new PricingError(
      "La pauta no corresponde a la Partida " + recipe.id + ".",
    );
  const result = breakdown(
    recipe,
    lines.filter((line) => line.use?.itemId === recipe.id),
  );
  if (result) apu[recipe.id] = result;
  else delete apu[recipe.id];
}

export function buildCosting(data: TenderDocument, study: Study) {
  const items = data.items ?? [];
  const apu = { ...data.costing?.apu };
  for (const recipe of study.recipes ?? [])
    applyRecipe(apu, items, recipe, study.lines);
  return { ...costingOf(items, apu), study };
}

export function reviewYield(
  study: Study,
  id: string,
  value: number,
  author: { by: string; on: string },
): Study {
  const target = study.lines.find((line) => line.id === id);
  if (!target?.use)
    throw new PricingError("Revisa el identificador del Insumo y su Partida.");
  return {
    ...study,
    lines: study.lines.map((line) =>
      line === target ? { ...line, yieldReview: { ...author, value } } : line,
    ),
  };
}
