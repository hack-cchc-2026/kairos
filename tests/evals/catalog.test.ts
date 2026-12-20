import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cycles } from "./cycles";

const active = [
  ...Array.from({ length: 18 }, (_, index) => "K" + (index + 1)),
  ...["B5", "B3", "B4", "B6", "B8", "B9", "B10", "B12"],
  ...Array.from({ length: 11 }, (_, index) => "T" + (index + 1)),
  "C1",
  "C2",
];

describe("the cycle catalog", () => {
  it("holds exactly the 39 active cycles of the brief, in its order", () => {
    expect(cycles.map((cycle) => cycle.id)).toEqual(active);
  });

  it.each(cycles)(
    "$id has evidence for acting and for abstaining or denying",
    (cycle) => {
      const kinds = new Set(cycle.evidence.map((item) => item.kind));

      expect(kinds.has("positive")).toBe(true);
      expect(kinds.has("abstention") || kinds.has("authorization")).toBe(true);
    },
  );

  // The run reports a missing test only for tiers it ran. This catches a
  // renamed test in every tier, browser and live included.
  it.each(
    cycles.flatMap((cycle) =>
      cycle.evidence
        .filter((item) => item.file !== "tests/evals/cases.test.ts")
        .map((item) => ({ id: cycle.id, ...item })),
    ),
  )("$id names a test in $file: $name", ({ file, name }) => {
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain(name);
  });
});
