import { expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { urgentActions } from "../src/tenders/urgent-actions";
import type { TenderDocument } from "../src/tenders/schema";

const now = new Date("2026-12-18T09:00:00-03:00");
const [economic, experience, technical] = demoTender.criteria.items;
const short: TenderDocument = {
  ...demoTender,
  criteria: {
    ...demoTender.criteria,
    items: [
      economic,
      experience,
      { ...technical, weight: technical.weight - 5 },
    ],
  },
};
const amount = { amount: 125_000_000, confirmed: false };

it("counts a blocking Hallazgo and the unconfirmed amount, never a warning", () => {
  const actions = urgentActions(short, amount, now);

  expect(actions.map((action) => action.key)).toEqual([
    "criteria-total:criteria.items",
    "amount:125000000",
  ]);
  expect(actions[1]).toMatchObject({
    role: "procurement",
    action: "Confirmar el monto",
  });
});

it("keeps the same actions when the review runs again and drops each as it is resolved", () => {
  expect(urgentActions(short, amount, now)).toEqual(
    urgentActions(short, amount, now),
  );
  expect(urgentActions(demoTender, amount, now)).toHaveLength(1);
  expect(
    urgentActions(demoTender, { ...amount, confirmed: true }, now),
  ).toHaveLength(0);
});

it("asks again for a confirmation when the amount changes", () => {
  const changed = urgentActions(
    demoTender,
    { amount: 130_000_000, confirmed: false },
    now,
  );

  expect(changed.map((action) => action.key)).toEqual(["amount:130000000"]);
  expect(
    urgentActions(demoTender, { amount: null, confirmed: false }, now),
  ).toEqual([]);
});

it("keeps each missing section visible when several findings have no citations", () => {
  const confirmed = { ...amount, confirmed: true };
  const draft = { ...demoTender, schedule: undefined, annexes: undefined };
  const missing = urgentActions(draft, confirmed, now);
  const remaining = urgentActions(
    { ...draft, schedule: demoTender.schedule },
    confirmed,
    now,
  );

  expect(missing.map(({ reason }) => reason)).toEqual([
    expect.stringContaining("Cronograma"),
    expect.stringContaining("Anexos"),
  ]);
  expect(remaining).toEqual([missing[1]]);
});

it("distinguishes two out-of-order milestone pairs in one Cronograma", () => {
  const { schedule } = demoTender;
  const draft = {
    ...demoTender,
    schedule: {
      ...schedule,
      questionsEnd: "2026-12-17T09:00:00-03:00",
      opening: schedule.publication,
    },
  };

  const actions = urgentActions(draft, { ...amount, confirmed: true }, now);

  expect(actions).toHaveLength(2);
  expect(new Set(actions.map(({ key }) => key)).size).toBe(2);
});
