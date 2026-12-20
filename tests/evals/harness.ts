import { expect, it } from "vitest";
import { sabotageOf } from "./summary";

const sabotaged = new Set(sabotageOf(process.env.EVAL_SABOTAGE));

// Unmet criteria as readable lines. An empty list means the case passes.
export function same<T>(label: string, actual: T, expected: T): string[] {
  const want = JSON.stringify(expected);
  const got = JSON.stringify(actual);

  return got === want ? [] : [`${label}: expected ${want}, got ${got}`];
}

type Case<T> = {
  cycle: string;
  kind: "positive" | "abstention" | "authorization";
  name: string;
  observe: () => T | Promise<T>;
  grade: (observed: T) => string[];
  // A plausible wrong result. Its grade must not be empty.
  sabotage: (observed: T) => T;
};

// One eval case: the product's result must meet the criteria, and the grader
// must reject a deliberate failure, so a vacuous grader cannot pass.
export function evalCase<T>(spec: Case<T>) {
  const title = `${spec.cycle} ${spec.kind}: ${spec.name}`;

  it(title, async () => {
    const observed = await spec.observe();
    const graded = sabotaged.has(spec.cycle)
      ? spec.sabotage(observed)
      : observed;

    expect(spec.grade(graded)).toEqual([]);
  });

  it(`${title} · the grader rejects a deliberate failure`, async () => {
    expect(spec.grade(spec.sabotage(await spec.observe()))).not.toEqual([]);
  });
}
