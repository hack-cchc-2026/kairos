import { describe, expect, it } from "vitest";
import { assessViability } from "../src/offers/viability";
import { demoCompany } from "../src/offers/demo-company";
import { demoTender } from "../src/tenders/demo";
import { citationIssues, isolatedDatabase } from "./live-evidence";

const tender = demoTender;
const written = () => {
  const { areas } = assessViability({
    tender,
    company: demoCompany,
    evidence: [],
    today: "2026-01-01",
  });
  const area = ({ verdict, checks }: (typeof areas)["legal"]) => ({
    verdict,
    reason: "Borrador",
    citations: checks,
  });

  return {
    legalViability: area(areas.legal),
    economicViability: area(areas.economic),
    technicalViability: area(areas.technical),
  };
};

describe("citationIssues", () => {
  it("accepts the three areas the app computes from the Ficha and the Licitación", () => {
    expect(citationIssues(written(), tender, demoCompany)).toEqual([]);
  });

  it("names an area the offer does not hold", () => {
    const data: Record<string, unknown> = written();
    delete data.legalViability;

    expect(citationIssues(data, tender, demoCompany)).toEqual([
      "legalViability: missing",
    ]);
  });

  it("rejects a quote the Licitación does not publish at that path", () => {
    const data = written();
    data.technicalViability.citations[0] = {
      ...data.technicalViability.citations[0],
      tender: { path: "general.buyer.region", quote: "Región inventada" },
    };

    expect(citationIssues(data, tender, demoCompany)).toEqual([
      "technicalViability.0: tender general.buyer.region quotes «Región inventada»",
    ]);
  });

  it("rejects a quote the Ficha does not hold at that path", () => {
    const data = written();
    data.economicViability.citations[0] = {
      ...data.economicViability.citations[0],
      company: { path: "amountRange", quote: "CLP 1" },
    };

    expect(citationIssues(data, tender, demoCompany)).toEqual([
      "economicViability.0: Ficha amountRange quotes «CLP 1»",
    ]);
  });
});

describe("isolatedDatabase", () => {
  const app = "http://localhost:3411";

  it("accepts a loopback database on the app's host", () => {
    expect(
      isolatedDatabase("postgres://u:p@localhost:56428/live", app),
    ).toBeNull();
  });

  it("refuses a remote database", () => {
    expect(
      isolatedDatabase("postgres://u:p@db.example.com:5432/live", app),
    ).toMatch(/db\.example\.com/);
  });

  it("refuses a database on another host than the app", () => {
    expect(
      isolatedDatabase(
        "postgres://u:p@127.0.0.1:56428/live",
        "https://bob.example.com",
      ),
    ).toMatch(/bob\.example\.com/);
  });

  it("refuses a missing database URL", () => {
    expect(isolatedDatabase(undefined, app)).toMatch(/DATABASE_URL/);
  });
});
