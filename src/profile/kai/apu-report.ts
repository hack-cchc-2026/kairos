import { itemCosts, isPending } from "../../tenders/costing";
import type { estimate } from "../../tenders/estimate";
import type { Line, Study } from "../../tenders/reference-prices";
import { consumption, priorUse } from "../../tenders/yields";

export type Estimate = Awaited<ReturnType<typeof estimate>>;
type Recipe = NonNullable<Study["recipes"]>[number];

function evidence(line: Line, recipe: Recipe) {
  const prior = priorUse(line, recipe);
  if (!prior || prior.source.kind !== "offer") return "Dato ingresado por ti";
  const { source, usage } = prior;
  return (
    source.file +
    " · p. " +
    source.page +
    " · " +
    source.date +
    " · misma Partida, unidad, especificación, alcance y condiciones · " +
    usage.consumed +
    " " +
    line.unit +
    " por " +
    usage.output +
    " " +
    usage.unit
  );
}
function explain(line: Line, recipe: Recipe) {
  const rate = consumption(line, recipe);
  if (rate === undefined) return "Falta el rendimiento de " + line.id + ".";
  const unit = line.unit + "/" + recipe.unit;
  const review = line.yieldReview;
  const basis = evidence(line, recipe);
  if (!review)
    return (
      line.id +
      " · " +
      rate.toLocaleString("es-CL") +
      " " +
      unit +
      " · pauta apu.txt"
    );
  const status =
    "pending" in review
      ? "estimado por revisar"
      : "revisado por ti el " + review.on;
  return (
    line.id +
    " · " +
    rate.toLocaleString("es-CL", { maximumSignificantDigits: 17 }) +
    " " +
    unit +
    " · " +
    status +
    " · " +
    basis
  );
}

export function apuReport({ costing, items }: Estimate) {
  const costs = itemCosts(items, costing.apu);
  const { study } = costing;
  return (study.recipes ?? []).flatMap((recipe) => {
    const total = costs.find((c) => c.id === recipe.id)?.total;
    const lines = study.lines.filter((line) => line.use?.itemId === recipe.id);
    const pending = lines.some(
      (line) => "pending" in line.review || isPending(line.yieldReview),
    );
    return [
      recipe.description + " · " + itemAmount(total, pending),
      ...lines.map((line) => explain(line, recipe)),
      "Gastos generales " +
        recipe.overheadPct +
        " % y utilidad " +
        recipe.profitPct +
        " % sobre el costo directo.",
      "Para revisar el rendimiento, escribe «APU rendimiento identificador valor».",
    ];
  });
}
function itemAmount(
  total: ReturnType<typeof itemCosts>[number]["total"] | undefined,
  pending: boolean,
) {
  if (total === undefined || isPending(total)) return "Costo pendiente";
  return (
    "$" +
    total.toLocaleString("es-CL") +
    (pending ? " provisional" : " confirmado")
  );
}
