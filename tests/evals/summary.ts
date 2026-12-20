import type { Cycle, Evidence, Tier } from "./cycles";

export type Outcome = {
  file: string;
  name: string;
  state: "passed" | "failed" | "skipped" | "pending";
};

type CaseStatus = "passed" | "failed" | "missing" | "not-run";

export type CaseResult = Evidence & { status: CaseStatus };

export type CycleResult = {
  cycle: Cycle;
  status: "pass" | "partial" | "fail" | "not-run";
  cases: CaseResult[];
  authorizationFailures: number;
};

const matches = (evidence: Evidence, outcome: Outcome) =>
  outcome.file === evidence.file &&
  (evidence.prefix
    ? outcome.name.startsWith(evidence.name)
    : outcome.name === evidence.name);

const statesOf = (evidence: Evidence, outcomes: readonly Outcome[]) =>
  new Set(
    outcomes.flatMap((outcome) =>
      matches(evidence, outcome) ? [outcome.state] : [],
    ),
  );

function caseStatus(
  evidence: Evidence,
  outcomes: readonly Outcome[],
  ran: ReadonlySet<Tier>,
): CaseStatus {
  if (!ran.has(evidence.tier)) return "not-run";

  const states = statesOf(evidence, outcomes);

  if (states.size === 0) return "missing";
  if (states.has("failed")) return "failed";

  return states.has("passed") ? "passed" : "not-run";
}

const broken = (item: CaseResult) =>
  item.status === "failed" || item.status === "missing";

const passedKinds = (cases: CaseResult[]) =>
  new Set(
    cases.flatMap((item) => (item.status === "passed" ? [item.kind] : [])),
  );

const bothPaths = (kinds: ReadonlySet<Evidence["kind"]>) =>
  kinds.has("positive") &&
  (kinds.has("abstention") || kinds.has("authorization"));

function cycleStatus(cases: CaseResult[]): CycleResult["status"] {
  if (cases.some(broken)) return "fail";

  const kinds = passedKinds(cases);

  if (kinds.size === 0) return "not-run";

  return bothPaths(kinds) ? "pass" : "partial";
}

// A cycle passes when the evidence that ran covers acting and abstaining and
// all of it passed. A referenced test the run did not find fails the cycle.
export function summarize(
  cycles: readonly Cycle[],
  outcomes: readonly Outcome[],
  ran: ReadonlySet<Tier>,
): CycleResult[] {
  return cycles.map((cycle) => {
    const cases = cycle.evidence.map((evidence) => ({
      ...evidence,
      status: caseStatus(evidence, outcomes, ran),
    }));

    return {
      cycle,
      status: cycleStatus(cases),
      cases,
      authorizationFailures: cases.filter(
        (item) => item.kind === "authorization" && item.status === "failed",
      ).length,
    };
  });
}

// EVAL_SABOTAGE=T8,B12 feeds each named cycle's deliberate failure to its
// grader, so the run shows those cycles failing end to end.
export const sabotageOf = (value = "") =>
  value
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");

// A failed test of the run, or a suite that failed outside its tests (name
// null), whether or not the catalog cites it.
export type Failure = { file: string; name: string | null };

export type RunInfo = {
  commit: string;
  date: string;
  tiers: ReadonlySet<Tier>;
  sabotage: readonly string[];
  failures: readonly Failure[];
};

const plural = (count: number, word: string) =>
  count + " " + word + (count === 1 ? "" : "s");

// The run's own result comes first, so a failed suite the catalog does not
// cite never hides behind passing cycles.
function runLines(failures: readonly Failure[]) {
  if (failures.length === 0) return ["Run: every test and suite passed.", ""];

  const tests = failures.filter((failure) => failure.name !== null).length;

  return [
    `RUN FAILED: ${plural(tests, "test")} and ${plural(failures.length - tests, "suite")} failed. Cycle statuses cover only catalog evidence.`,
    "",
    ...failures.map(({ file, name }) =>
      name === null
        ? `- failed suite ${file}`
        : `- failed test ${file} › ${cell(name)}`,
    ),
    "",
  ];
}

const count = (cases: CaseResult[], status: CaseStatus) =>
  cases.filter((item) => item.status === status).length;

const label = (status: CycleResult["status"]) =>
  status.toUpperCase().replace("-", " ");

const cell = (text: string) => text.replaceAll("|", "\\|");

export function formatReport(results: CycleResult[], run: RunInfo) {
  const totals = (status: CycleResult["status"]) =>
    results.filter((result) => result.status === status).length;
  const lines = [
    "# Behavior and regression evals",
    "",
    `Commit ${run.commit} · ${run.date} · tiers run: ${[...run.tiers].join(", ")}`,
    "",
    "No live model ran. Rules use product functions; simulated and postgres tiers use the demo simulator or a scripted provider. Browser evidence runs only with `npm run e2e`.",
    "",
    ...(run.sabotage.length > 0
      ? [`Deliberate failure injected: ${run.sabotage.join(", ")}`, ""]
      : []),
    ...runLines(run.failures),
    "Evidence status covers only the tests that ran. A PASS cycle can still list gaps: criteria of the brief that no test checks.",
    "",
    `PASS ${totals("pass")} · PARTIAL ${totals("partial")} · FAIL ${totals("fail")} · NOT RUN ${totals("not-run")} · authorization failures ${results.reduce((sum, result) => sum + result.authorizationFailures, 0)} · cycles with gaps ${results.filter((result) => result.cycle.gaps.length > 0).length}`,
    "",
    "| Cycle | Evidence | Passed | Failed | Missing | Not run | Gaps |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...results.map(
      ({ cycle, status, cases }) =>
        `| ${cycle.id} | ${label(status)} | ${count(cases, "passed")} | ${count(cases, "failed")} | ${count(cases, "missing")} | ${count(cases, "not-run")} | ${cycle.gaps.length} |`,
    ),
    "",
  ];

  for (const { cycle, status, cases } of results) {
    lines.push(`## ${cycle.id} · ${cycle.title} · ${label(status)}`, "");

    for (const item of cases)
      lines.push(
        `- ${item.status} (${item.kind}, ${item.tier}) ${item.file} › ${cell(item.name)}`,
      );

    for (const gap of cycle.gaps) lines.push(`- gap: ${gap}`);
    lines.push("");
  }

  return lines.join("\n");
}
