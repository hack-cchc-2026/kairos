import {
  compareWithPrevious,
  costingOf,
  isPending,
  itemCosts,
  type ItemCost,
} from "./costing";
import type { TenderDocument } from "./schema";
import type { Study } from "./reference-prices";

type Items = NonNullable<TenderDocument["items"]>;
type Scope = NonNullable<Study["budgetScope"]>;

function matches(item: Items[number], entry: Scope[number]) {
  return (
    item.description === entry.description &&
    item.unit === entry.unit &&
    item.quantity === entry.quantity &&
    item.specifications === entry.specifications
  );
}
function sameScope(items: Items, scope?: Scope) {
  if (!scope || items.length !== scope.length) return false;
  const indexed = new Map(scope.map((entry) => [entry.id, entry]));
  return items.every((item) => {
    const entry = indexed.get(item.id);
    return entry && matches(item, entry);
  });
}

function subtotal(costs: ItemCost[]) {
  const known = costs.flatMap(({ total }) => (isPending(total) ? [] : [total]));
  if (!known.length) return null;
  const amount = known.reduce((sum, value) => sum + BigInt(value), 0n);
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

function potential(
  total: number,
  available: number | null,
  items: Items,
  study: Study,
) {
  if (available === null || available <= total) return null;
  return sameScope(items, study.budgetScope) ? available - total : null;
}
function availableOf({ budget }: TenderDocument) {
  if (!budget || isPending(budget.available)) return null;
  return budget.available;
}

export function budgetReport(
  data: TenderDocument,
  { apu, study }: NonNullable<TenderDocument["costing"]> & { study: Study },
) {
  const items = data.items ?? [];
  const { referenceBudget } = costingOf(items, apu);
  const available = availableOf(data);
  if (isPending(referenceBudget))
    return {
      total: null,
      subtotal: subtotal(itemCosts(items, apu)),
      available,
      savings: null,
      history: null,
      provisional: true,
    };
  const provisional = study.lines.some(
    (line) => isPending(line.review) || isPending(line.yieldReview),
  );
  const history = data.previousTender
    ? compareWithPrevious(data.previousTender, referenceBudget)
    : null;
  return {
    total: referenceBudget,
    subtotal: null,
    available,
    savings: potential(referenceBudget, available, items, study),
    history,
    provisional,
  };
}
