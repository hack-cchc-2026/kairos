import { defineConfig } from "vitest/config";
import { cycles, runnableTiers, type Tier } from "./tests/evals/cycles";
import { BehaviorReporter } from "./tests/evals/reporter";

// npm run evals runs the rules and simulated tiers. With EVAL_POSTGRES=1 it
// also runs the PostgreSQL tests in a temporary database, as test:postgres does.
const postgres = process.env.EVAL_POSTGRES === "1";
const tiers = new Set<Tier>(
  runnableTiers.filter((tier) => postgres || tier !== "postgres"),
);
const files = new Set(
  cycles.flatMap((cycle) =>
    cycle.evidence.flatMap((item) => (tiers.has(item.tier) ? [item.file] : [])),
  ),
);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: [...files, "tests/evals/*.test.ts"],
    globalSetup: postgres ? ["tests/postgres-setup.ts"] : [],
    fileParallelism: !postgres,
    testTimeout: 30000,
    hookTimeout: 30000,
    reporters: ["default", new BehaviorReporter(tiers)],
  },
});
