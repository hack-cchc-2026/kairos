import { expect, it } from "vitest";
import { awaitingRebuild, notSaved } from "../src/tenders/history";
import { demoTender } from "../src/tenders/demo";

const previousTender = "2345-96-LR26";

it("lists each stated change the draft does not hold yet, so KAI cannot claim it saved", () => {
  const months = demoTender.general.contract.durationMonths;
  const first = demoTender.items[0];
  const stated = {
    previousTender,
    changes: [
      { dimension: "deadlines" as const, value: 18 },
      { dimension: "scope" as const, value: "Solo el tramo sur" },
      { dimension: "quantities" as const, value: { p1: 1 } },
      { dimension: "budget" as const, value: 1_000_000 },
    ],
  };

  expect(months).not.toBe(18);
  expect(awaitingRebuild(demoTender, stated)).toEqual([
    "deadlines",
    "scope",
    "quantities",
  ]);
  expect(awaitingRebuild({}, stated)).toEqual([
    "deadlines",
    "scope",
    "quantities",
  ]);
  expect(
    awaitingRebuild(
      {
        ...demoTender,
        general: {
          ...demoTender.general,
          contract: { ...demoTender.general.contract, durationMonths: 18 },
        },
        requirement: { ...demoTender.requirement, scope: "Solo el tramo sur" },
        items: [{ ...first, quantity: 1 }, ...demoTender.items.slice(1)],
      },
      stated,
    ),
  ).toEqual([]);
  // A change without a new value waits for the person, not for a rebuild.
  expect(
    awaitingRebuild(demoTender, {
      previousTender,
      changes: [{ dimension: "deadlines" }],
    }),
  ).toEqual([]);
});

it("tells KAI in words that a stated contract length is not saved while the draft lacks its general part", () => {
  const stated = {
    previousTender,
    changes: [{ dimension: "deadlines" as const, value: 18 }],
  };
  const notice = notSaved({}, awaitingRebuild({}, stated));

  expect(notice).toContain("NOT saved");
  expect(notice).toContain("deadlines");
  expect(notice).toContain("no general part");
  expect(notice).toContain("never say");
  expect(notSaved(demoTender, ["scope"])).not.toContain("no general part");
  expect(notSaved(demoTender, [])).toBeUndefined();
});
