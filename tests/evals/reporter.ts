import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import type { Reporter, TestModule } from "vitest/node";
import { cycles, type Tier } from "./cycles";
import { formatReport, sabotageOf, summarize, type Outcome } from "./summary";

const directory = "eval-results";

function commit() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

// Maps the run's results onto the cycle catalog and writes the report to
// eval-results/behavior.md and .json. Vitest still sets the exit code.
export class BehaviorReporter implements Reporter {
  constructor(private readonly tiers: ReadonlySet<Tier>) {}

  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    const outcomes: Outcome[] = modules.flatMap((module) =>
      Array.from(module.children.allTests(), (test) => ({
        file: module.relativeModuleId,
        name: test.name,
        state: test.result().state,
      })),
    );
    const results = summarize(cycles, outcomes, this.tiers);
    const failures = modules.flatMap((module) => {
      const tests = outcomes.flatMap((outcome) =>
        outcome.file === module.relativeModuleId && outcome.state === "failed"
          ? [{ file: outcome.file, name: outcome.name }]
          : [],
      );
      const suite =
        module.state() === "failed" && tests.length === 0
          ? [{ file: module.relativeModuleId, name: null }]
          : [];

      return [...tests, ...suite];
    });
    const run = {
      commit: commit(),
      date: new Date().toISOString(),
      tiers: this.tiers,
      sabotage: sabotageOf(process.env.EVAL_SABOTAGE),
      failures,
    };
    const report = formatReport(results, run);

    mkdirSync(directory, { recursive: true });
    writeFileSync(directory + "/behavior.md", report);
    writeFileSync(
      directory + "/behavior.json",
      JSON.stringify(
        {
          ...run,
          tiers: [...run.tiers],
          failures: run.failures,
          cycles: results.map(
            ({ cycle, status, cases, authorizationFailures }) => ({
              id: cycle.id,
              status,
              authorizationFailures,
              cases,
              gaps: cycle.gaps,
            }),
          ),
        },
        null,
        2,
      ),
    );
    process.stdout.write(
      "\n" +
        report.slice(0, report.indexOf("\n## ")) +
        `\nFull report: ${directory}/behavior.md\n`,
    );
  }
}
