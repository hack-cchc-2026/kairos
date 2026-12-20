import { describe, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { applyTenderWrite, Rejected } from "../src/tenders/rules";
import { tenderWrite, type TenderWrite } from "../src/tenders/schema";
import {
  canWrite,
  offerPartNames,
  tenderPartNames,
  writers,
  type Scope,
  type Writer,
} from "../src/shared/writers";

const draft = {
  status: "draft" as const,
  data: { general: demoTender.general },
};

const bases: TenderWrite = { part: "bases", value: demoTender.bases };

const rejection = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof Rejected) return error;
  }

  throw new Error("Expected a Rejected error.");
};

describe("parsing a tender write", () => {
  it("refuses a repeated id at its path", () => {
    const [first] = demoTender.items;
    const parsed = tenderWrite.safeParse({
      part: "items",
      value: [first, first],
    });

    expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "value.1.id",
    ]);
  });
});

describe("writing the sources of reconstructed data", () => {
  const citation = { attachmentId: "a1", page: 3, quote: "Plazo: 12 meses" };

  it("keeps a page citation per datum path of the history-analyst's parts", () => {
    const next = applyTenderWrite(draft, "history-analyst", {
      part: "sources",
      value: { "general.contract.durationMonths": citation },
    });

    expect(next.sources).toEqual({
      "general.contract.durationMonths": citation,
    });
  });

  it.each(["costing.referenceBudget", "general", "items..quantity"])(
    "refuses a source for %s",
    (path) => {
      const parsed = tenderWrite.safeParse({
        part: "sources",
        value: { [path]: citation },
      });

      expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toEqual(
        ["value." + path],
      );
    },
  );
});

describe("writing a tender part", () => {
  it("lets each writer replace only its own part", () => {
    const next = applyTenderWrite(draft, "bases-writer", bases);

    expect(next).toEqual({
      general: demoTender.general,
      bases: demoTender.bases,
    });
  });

  const [economic, experience, technical] = demoTender.criteria.items;

  it.each<[string, TenderWrite]>([
    [
      "criteria.items.2.weight",
      {
        part: "criteria",
        value: {
          ...demoTender.criteria,
          items: [economic, experience, { ...technical, weight: 14.996 }],
        },
      },
    ],
    [
      "technicalOffer.0.id",
      {
        part: "technicalOffer",
        value: [
          { id: "constructor", title: "Sección", criterionId: "c-technical" },
        ],
      },
    ],
  ])("refuses a typed write outside the schema at %s", (path, write) => {
    const error = rejection(() => applyTenderWrite(draft, "user", write));

    expect(error.status).toBe(422);
    expect(error.issues.map((issue) => issue.path)).toEqual([path]);
  });

  it("refuses the consistency reviewer on a Bases clause and keeps the data", () => {
    const error = rejection(() =>
      applyTenderWrite(draft, "consistency-reviewer", bases),
    );

    expect(error.status).toBe(403);
    expect(error.issues.map((issue) => issue.path)).toEqual(["bases"]);
    expect(draft.data).toEqual({ general: demoTender.general });
  });

  it("lets the consistency reviewer write findings", () => {
    const next = applyTenderWrite(draft, "consistency-reviewer", {
      part: "findings",
      value: [],
    });

    expect(next.findings).toEqual([]);
  });

  it("refuses every writer on a published tender", () => {
    const published = { status: "published" as const, data: demoTender };

    for (const writer of writers) {
      const write: TenderWrite =
        writer === "consistency-reviewer"
          ? { part: "findings", value: [] }
          : bases;

      expect(
        rejection(() => applyTenderWrite(published, writer, write)).status,
      ).toBe(canWrite(writer, `tender.${write.part}`) ? 409 : 403);
    }

    expect(
      rejection(() => applyTenderWrite(published, "user", bases)).message,
    ).toBe("La licitación publicada no se puede editar.");
  });
});

const tenderScopes = tenderPartNames.map((part) => `tender.${part}` as const);
const offerScopes = offerPartNames.map((part) => `offer.${part}` as const);
const scopes: Scope[] = [
  ...tenderScopes,
  "tender.publish",
  ...offerScopes,
  "offer.submit",
];

const allowed: Record<Writer, Scope[]> = {
  kai: ["tender.publish"],
  bob: [],
  "history-analyst": [
    "tender.requirement",
    "tender.previousTender",
    "tender.general",
    "tender.items",
    "tender.sources",
    "tender.budget",
  ],
  "budget-estimator": ["tender.costing", "tender.procedure", "tender.schedule"],
  "bases-writer": [
    "tender.requisites",
    "tender.criteria",
    "tender.bases",
    "tender.annexes",
    "tender.technicalOffer",
  ],
  "consistency-reviewer": ["tender.findings"],
  // ADR 0033: one analyst per area; nobody but its analyst writes an area of
  // the Viabilidad.
  "legal-analyst": ["offer.legalViability", "offer.annexes", "offer.doubts"],
  "financial-analyst": ["offer.economicViability", "offer.economic"],
  "technical-analyst": [
    "offer.technicalViability",
    "offer.technical",
    "offer.apu",
  ],
  "buyer-advocate": ["offer.buyerReview"],
  "bidder-advocate": ["offer.bidderReview"],
  user: [
    ...tenderScopes.filter((scope) => scope !== "tender.findings"),
    "tender.publish",
    ...offerScopes.filter(
      (scope) => !scope.endsWith("Viability") && !scope.endsWith("Review"),
    ),
    "offer.submit",
  ],
};

describe("write permissions", () => {
  it.each(
    writers.flatMap((writer) =>
      scopes.map((scope) => [writer, scope] as const),
    ),
  )("%s on %s matches the permission table", (writer, scope) => {
    expect(canWrite(writer, scope)).toBe(allowed[writer].includes(scope));
  });
});
