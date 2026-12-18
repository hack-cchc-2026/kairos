import { describe, expect, it } from "vitest";
import { compact, activeNotes } from "../src/server/memory";
import { memorySettings } from "../src/shared/contracts";

describe("compaction of completed exchanges", () => {
  const pair = (i: number) => [
    { role: "user" as const, text: "Question " + i, position: i * 2 - 1 },
    { role: "assistant" as const, text: "Answer " + i, position: i * 2 },
  ];
  const initial = { summary: "", through: 0 };
  it("preserves role, order and position even when failed turns leave gaps", () => {
    const first = compact(initial, pair(1));
    expect(first.through).toBe(2);
    expect(first.summary).toContain("user: Question 1");
    expect(first.summary).toContain("assistant: Answer 1");
    const next = compact(first, pair(3));
    expect(next.through).toBe(6);
    expect(next.summary.indexOf("Question 1")).toBeLessThan(
      next.summary.indexOf("Question 3"),
    );
    expect(compact(next, [...pair(1), ...pair(3)])).toEqual(next);
  });
  it("keeps the opening goal and latest information within a bounded summary", () => {
    let state = initial;
    for (let i = 1; i <= 100; i++)
      state = compact(
        state,
        pair(i).map((m) => ({
          ...m,
          text: m.text + " x".repeat(5000) + " END",
        })),
      );
    expect(state.summary.length).toBeLessThanOrEqual(4000);
    expect(state.summary).toContain("Question 1 ");
    expect(state.summary).toContain("Answer 100 ");
    expect(state.summary).toContain("END");
    expect(state.through).toBe(200);
  });
  it("keeps multiline text inside a single excerpt", () => {
    expect(
      compact(initial, [{ role: "user", text: "a\nb   c", position: 3 }])
        .summary,
    ).toBe("user: a b c");
  });
});
describe("account notes", () => {
  it("are opt-in and never take an identity from submitted fields", () => {
    expect(activeNotes(undefined)).toBeUndefined();
    expect(activeNotes({ enabled: false, notes: "private" })).toBeUndefined();
    expect(activeNotes({ enabled: true, notes: "use SI" })).toBe("use SI");
    expect(
      memorySettings.safeParse({ enabled: true, notes: "a", userId: "foreign" })
        .success,
    ).toBe(false);
    expect(
      memorySettings.safeParse({ enabled: true, notes: " ".repeat(3) }).success,
    ).toBe(false);
    expect(
      memorySettings.safeParse({ enabled: true, notes: "a".repeat(2001) })
        .success,
    ).toBe(false);
  });
});
