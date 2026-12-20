import { describe, expect, it } from "vitest";
import {
  calibrate,
  calibrationExample,
  creditedExperience,
} from "@/tenders/rubric-calibration";

// K13: synthetic calibration case of the brief. It supports drafting the
// rubric only; no real offer is graded.
describe("rubric calibration", () => {
  it("credits 42 unique months from two overlapping comparable contracts and excludes the smaller one", () => {
    const { months, score, contracts } = creditedExperience(
      calibrationExample.contracts,
      calibrationExample.comparability,
    );

    expect(months).toBe(42);
    expect(score).toBe(70);
    expect(contracts.map((c) => [c.id, c.newMonths, c.excluded])).toEqual([
      ["C", 0, ["duration", "amount", "tasks"]],
      ["A", 24, []],
      ["B", 18, []],
    ]);
  });

  it("scores methodology 77,5 and the total 80,625, then 82,5 and 82,375 when training rises from 50 to 100", () => {
    const before = calibrate(calibrationExample);
    const methodology = calibrationExample.methodology.map((row) =>
      row.name === "Capacitación" ? { ...row, grade: 100 as const } : row,
    );
    const after = calibrate({ ...calibrationExample, methodology });

    expect(before).toMatchObject({
      status: "complete",
      methodology: 77.5,
      total: 80.625,
    });
    expect(after).toMatchObject({
      status: "complete",
      methodology: 82.5,
      total: 82.375,
    });
  });

  it("does not close the rubric with general weights at 95 %, nor spread the remainder", () => {
    const result = calibrate({
      ...calibrationExample,
      weights: { price: 40, experience: 25, methodology: 30 },
    });

    expect(result).toEqual({ status: "incomplete", level: "general", sum: 95 });
  });

  it("does not close the rubric with methodology weights at 95 %", () => {
    const methodology = calibrationExample.methodology.map((row, index) =>
      index === 0 ? { ...row, weight: 5 } : row,
    );

    expect(calibrate({ ...calibrationExample, methodology })).toEqual({
      status: "incomplete",
      level: "methodology",
      sum: 95,
    });
  });

  it("refuses a zero or fractional weight even when the sum is 100", () => {
    const result = calibrate({
      ...calibrationExample,
      weights: { price: 40.5, experience: 24.5, methodology: 35 },
    });

    expect(result).toMatchObject({ status: "incomplete", level: "general" });
  });

  it("caps experience at the proposed maximum of 60 months", () => {
    const long = [
      {
        id: "L",
        start: "2015-01",
        end: "2021-12",
        amount: 400,
        tasks: [...calibrationExample.comparability.tasks],
      },
    ];
    const rule = { ...calibrationExample.comparability, maxMonths: 120 };

    expect(creditedExperience(long, rule)).toMatchObject({
      months: 84,
      score: 100,
    });
  });
});
