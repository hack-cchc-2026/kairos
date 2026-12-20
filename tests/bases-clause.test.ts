import { describe, expect, it } from "vitest";
import { DEMO_PUBLISHED_AT, demoTender } from "../src/tenders/demo";
import { publishIssues } from "../src/tenders/rules";
import { tenderParts } from "../src/tenders/schema";

const now = new Date(DEMO_PUBLISHED_AT);

const legal = {
  pending: { role: "legal", reason: "Fijar el monto de la garantía." },
} as const;

describe("a Bases clause", () => {
  it("holds a Pendiente in place of its text and blocks publishing at its path", () => {
    const [guarantee, ...rest] = demoTender.bases.administrative;
    const bases = {
      ...demoTender.bases,
      administrative: [{ ...guarantee, text: legal }, ...rest],
    };

    expect(tenderParts.bases.safeParse(bases).success).toBe(true);
    expect(publishIssues({ ...demoTender, bases }, now)).toEqual([
      {
        path: "bases.administrative.0.text",
        message: "Dato pendiente: legal.",
      },
    ]);
  });

  it("records on a previous-tender origin the repealed regulation it cites and its replacement", () => {
    const [scope, disposal] = demoTender.bases.technical;
    const marked = {
      ...disposal,
      origin: {
        kind: "previous-tender",
        repealed: {
          cited: "Decreto 250",
          article: "Reglamento de la Ley N° 19.886, art. 121",
        },
      },
    } as const;
    const bases = { ...demoTender.bases, technical: [scope, marked] };

    expect(tenderParts.bases.safeParse(bases).success).toBe(true);
    expect(publishIssues({ ...demoTender, bases }, now)).toEqual([]);
  });

  it("blocks publishing while the replacement article is pending", () => {
    const [scope, disposal] = demoTender.bases.technical;
    const marked = {
      ...disposal,
      origin: {
        kind: "previous-tender",
        repealed: { cited: "D.S. N° 250", article: legal },
      },
    } as const;
    const bases = { ...demoTender.bases, technical: [scope, marked] };

    expect(tenderParts.bases.safeParse(bases).success).toBe(true);
    expect(publishIssues({ ...demoTender, bases }, now)).toEqual([
      {
        path: "bases.technical.1.origin.repealed.article",
        message: "Dato pendiente: legal.",
      },
    ]);
  });

  it("refuses a repealed mark on a clause that does not come from the previous tender", () => {
    const [scope, disposal] = demoTender.bases.technical;
    const marked = {
      ...scope,
      origin: {
        kind: "requirement",
        repealed: { cited: "Decreto 250", article: "art. 121" },
      },
    };

    expect(
      tenderParts.bases.safeParse({
        ...demoTender.bases,
        technical: [marked, disposal],
      }).success,
    ).toBe(false);
  });
});
