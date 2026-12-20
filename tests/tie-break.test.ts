import { expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { proposedTieBreak, withTieBreak } from "../src/tenders/tie-break";
import { publishIssues } from "../src/tenders/rules";
import { pendingFor, type TenderDocument } from "../src/tenders/schema";

const now = new Date("2026-12-18T09:00:00-03:00");
const paths = (data: TenderDocument) =>
  publishIssues(data, now).map((issue) => issue.path);

it("proposes the drafting rule when the tie-break is missing or pending", () => {
  expect(proposedTieBreak(demoTender)).toBe(demoTender.criteria.tieBreak);
  const missing = {
    ...demoTender,
    criteria: { items: demoTender.criteria.items },
  };
  expect(proposedTieBreak(missing)).toMatch(/^En caso de empate/);
  const pending = {
    ...demoTender,
    criteria: {
      ...demoTender.criteria,
      tieBreak: pendingFor("procurement", "Fijar"),
    },
  };
  expect(proposedTieBreak(pending)).toMatch(/^En caso de empate/);
});

it("lets the buyer validate, change or remove the tie-break, and a removed one holds publication", () => {
  const changed = withTieBreak(
    demoTender,
    "Se adjudica a la oferta con mayor puntaje técnico.",
  );
  expect(changed.criteria?.tieBreak).toBe(
    "Se adjudica a la oferta con mayor puntaje técnico.",
  );
  expect(changed.criteria?.items).toEqual(demoTender.criteria.items);
  const removed = withTieBreak(demoTender, null);
  expect(removed.criteria?.tieBreak).toBeUndefined();
  expect(paths(removed)).toContain("findings.tie-break-1");
  const pending = withTieBreak(
    {
      ...demoTender,
      criteria: {
        ...demoTender.criteria,
        tieBreak: pendingFor("procurement", "Fijar"),
      },
    },
    proposedTieBreak(demoTender),
  );
  expect(paths(pending)).not.toContain("criteria.tieBreak");
  expect(() => withTieBreak({}, "x")).toThrow(
    expect.objectContaining({ status: 409 }),
  );
});
