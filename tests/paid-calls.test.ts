import { describe, expect, it } from "vitest";
import { RunTrace } from "../src/server/trace";
import { paidCalls, turnCostUsd } from "../src/server/paid";
import { Problem } from "../src/server/files";

const price = { inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5 };
const search = async () => ({
  value: "quote",
  usage: { input_tokens: 1000000, output_tokens: 0 },
  feeUsd: 0.01,
});

describe("a call a tool pays for", () => {
  it("adds its tokens and its fee to what the turn spent", async () => {
    const trace = new RunTrace("run", "bob", "gpt-test");
    const budget = { price, remainingUsd: 1 };
    const paid = paidCalls(trace, budget, "financial-analyst", new Map());

    expect(await paid.run("p1", 2, search)).toBe("quote");
    expect(trace.usage()).toEqual({ input: 1000000, output: 0 });
    expect(turnCostUsd(trace, budget)).toBeCloseTo(0.11);
  });

  it("gives each subject a limited number of calls per turn", async () => {
    const counts = new Map<string, number>();
    const trace = new RunTrace("run", "bob", "gpt-test");
    const first = paidCalls(trace, undefined, "financial-analyst", counts);
    const second = paidCalls(trace, undefined, "financial-analyst", counts);
    let calls = 0;
    const counted = async () => {
      calls++;
      return search();
    };

    await first.run("p1", 2, counted);
    await second.run("p1", 2, counted);

    expect(await first.run("p1", 2, counted)).toBeNull();
    expect(await first.run("p2", 2, counted)).toBe("quote");
    expect(calls).toBe(3);
  });

  it("is refused before it runs once the turn reached its budget", async () => {
    const trace = new RunTrace("run", "bob", "gpt-test");
    const paid = paidCalls(
      trace,
      { price, remainingUsd: 0.1 },
      "financial-analyst",
      new Map(),
    );

    await paid.run("p1", 5, search);
    const refused = await paid.run("p2", 5, search).catch((error) => error);

    expect(refused).toBeInstanceOf(Problem);
    expect(refused.status).toBe(429);
    expect(trace.usage().input).toBe(1000000);
  });
});
