import type { Paid, PaidCalls } from "../profile/schemas";
import { cost, spendLimit, type Budget } from "./live";
import type { Actor, RunTrace } from "./trace";

// What the turn spent so far: tokens at the model's price plus tool fees.
export const turnCostUsd = (trace: RunTrace, budget: Budget) =>
  cost(trace.usage(), budget.price) + trace.feesUsd();

export function paidCalls(
  trace: RunTrace,
  budget: Budget | undefined,
  actor: Actor,
  counts: Map<string, number>,
): PaidCalls {
  return {
    async run<T>(key: string, limit: number, call: () => Promise<Paid<T>>) {
      const used = counts.get(key) ?? 0;

      if (used >= limit) return null;

      if (budget && turnCostUsd(trace, budget) >= budget.remainingUsd)
        throw spendLimit();

      counts.set(key, used + 1);
      const paid = await trace.model(actor, async () => {
        const result = await call();
        return { ...result, usage_metadata: result.usage };
      });
      trace.charge(paid.feeUsd);

      return paid.value;
    },
  };
}
