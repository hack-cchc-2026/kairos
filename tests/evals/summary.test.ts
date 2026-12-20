import { describe, expect, it } from "vitest";
import type { Cycle, Evidence } from "./cycles";
import { formatReport, sabotageOf, summarize, type Outcome } from "./summary";

const evidence = (
  kind: Evidence["kind"],
  name: string,
  tier: Evidence["tier"] = "rules",
): Evidence => ({ kind, tier, file: "tests/x.test.ts", name });

const cycle = (items: Evidence[], gaps: string[] = []): Cycle => ({
  id: "K0",
  group: "KAI",
  title: "Ciclo sintético",
  evidence: items,
  gaps,
});

const outcome = (name: string, state: Outcome["state"]): Outcome => ({
  file: "tests/x.test.ts",
  name,
  state,
});

const rules = new Set(["rules"] as const);

describe("summarizing a cycle", () => {
  it("passes when both paths ran and passed", () => {
    const [result] = summarize(
      [cycle([evidence("positive", "acts"), evidence("abstention", "waits")])],
      [outcome("acts", "passed"), outcome("waits", "passed")],
      rules,
    );

    expect(result.status).toBe("pass");
  });

  it("fails when a case fails, even if the other path passes", () => {
    const [result] = summarize(
      [cycle([evidence("positive", "acts"), evidence("abstention", "waits")])],
      [outcome("acts", "passed"), outcome("waits", "failed")],
      rules,
    );

    expect(result.status).toBe("fail");
    expect(result.cases.map((item) => item.status)).toEqual([
      "passed",
      "failed",
    ]);
  });

  it("fails on a referenced test the run did not find, so a rename is caught", () => {
    const [result] = summarize(
      [cycle([evidence("positive", "acts"), evidence("abstention", "gone")])],
      [outcome("acts", "passed")],
      rules,
    );

    expect(result.status).toBe("fail");
    expect(result.cases[1].status).toBe("missing");
  });

  it("is partial when the abstention path only exists in a tier that did not run", () => {
    const [result] = summarize(
      [
        cycle([
          evidence("positive", "acts"),
          evidence("abstention", "waits", "postgres"),
        ]),
      ],
      [outcome("acts", "passed")],
      rules,
    );

    expect(result.status).toBe("partial");
    expect(result.cases[1].status).toBe("not-run");
  });

  it("is not run when no tier of its evidence ran", () => {
    const [result] = summarize(
      [cycle([evidence("positive", "acts", "browser")])],
      [],
      rules,
    );

    expect(result.status).toBe("not-run");
  });

  it("counts every run of a parametrized test by its prefix", () => {
    const prefixed = {
      ...evidence("positive", "acts on"),
      prefix: true as const,
    };
    const [result] = summarize(
      [cycle([prefixed, evidence("abstention", "waits")])],
      [
        outcome("acts on 1", "passed"),
        outcome("acts on 2", "failed"),
        outcome("waits", "passed"),
      ],
      rules,
    );

    expect(result.status).toBe("fail");
  });

  it("matches only the file the evidence names", () => {
    const [result] = summarize(
      [cycle([evidence("positive", "acts"), evidence("abstention", "waits")])],
      [
        { ...outcome("acts", "passed"), file: "tests/y.test.ts" },
        outcome("waits", "passed"),
      ],
      rules,
    );

    expect(result.cases[0].status).toBe("missing");
  });

  it("treats a skipped test as not run", () => {
    const [result] = summarize(
      [cycle([evidence("positive", "acts"), evidence("abstention", "waits")])],
      [outcome("acts", "passed"), outcome("waits", "skipped")],
      rules,
    );

    expect(result.status).toBe("partial");
  });

  it("counts authorization failures apart from the others", () => {
    const [result] = summarize(
      [
        cycle([
          evidence("positive", "acts"),
          evidence("authorization", "denies"),
        ]),
      ],
      [outcome("acts", "failed"), outcome("denies", "failed")],
      rules,
    );

    expect(result.authorizationFailures).toBe(1);
  });
});

describe("the report", () => {
  it("lists each cycle with its status, the tiers run and its gaps, and states that no live model ran", () => {
    const results = summarize(
      [
        cycle(
          [evidence("positive", "acts"), evidence("abstention", "waits")],
          ["Sin medición propia."],
        ),
      ],
      [outcome("acts", "passed"), outcome("waits", "failed")],
      rules,
    );
    const report = formatReport(results, {
      commit: "abc123",
      date: "2026-12-19",
      tiers: rules,
      sabotage: [],
      failures: [],
    });

    expect(report).toContain("abc123");
    expect(report).toContain("| K0 | FAIL |");
    expect(report).toContain("Sin medición propia.");
    expect(report).toContain(
      "- failed (abstention, rules) tests/x.test.ts › waits",
    );
    expect(report).toMatch(/no live model/i);
  });

  it("counts the cycles that still have gaps and spells out a cycle that did not run", () => {
    const report = formatReport(
      summarize(
        [cycle([evidence("positive", "acts", "browser")], ["Sin capacidad."])],
        [],
        rules,
      ),
      {
        commit: "abc123",
        date: "2026-12-19",
        tiers: rules,
        sabotage: [],
        failures: [],
      },
    );

    expect(report).toContain("cycles with gaps 1");
    expect(report).toContain("| K0 | NOT RUN |");
  });

  it("heads the report with every failure of the run, even outside the catalog", () => {
    const report = formatReport(
      summarize(
        [
          cycle([
            evidence("positive", "acts"),
            evidence("abstention", "waits"),
          ]),
        ],
        [outcome("acts", "passed"), outcome("waits", "passed")],
        rules,
      ),
      {
        commit: "abc123",
        date: "2026-12-19",
        tiers: rules,
        sabotage: [],
        failures: [
          { file: "tests/y.postgres.test.ts", name: "sends once" },
          { file: "tests/z.test.ts", name: null },
        ],
      },
    );

    expect(report).toContain(
      "RUN FAILED: 1 test and 1 suite failed. Cycle statuses cover only catalog evidence.",
    );
    expect(report).toContain(
      "- failed test tests/y.postgres.test.ts › sends once",
    );
    expect(report).toContain("- failed suite tests/z.test.ts");
    expect(report.indexOf("RUN FAILED")).toBeLessThan(report.indexOf("PASS 1"));
  });

  it("says the run itself passed when nothing failed", () => {
    const report = formatReport([], {
      commit: "abc123",
      date: "2026-12-19",
      tiers: rules,
      sabotage: [],
      failures: [],
    });

    expect(report).toContain("Run: every test and suite passed.");
  });

  it("names a deliberately sabotaged cycle", () => {
    const report = formatReport([], {
      commit: "abc123",
      date: "2026-12-19",
      tiers: rules,
      sabotage: ["T8"],
      failures: [],
    });

    expect(report).toContain("Deliberate failure injected: T8");
  });
});

describe("the sabotage setting", () => {
  it("lists each named cycle trimmed and ignores empty entries", () => {
    expect(sabotageOf(" T8, B12,,")).toEqual(["T8", "B12"]);
    expect(sabotageOf(undefined)).toEqual([]);
  });
});
