import { z } from "zod";
import { id, text, type PublicTender } from "../tenders/schema";
import {
  clp,
  companyFact,
  regionCode,
  sameRegion,
  type CompanyProfile,
  type Fact,
} from "./company";
import type { OfferPart } from "../shared/writers";
import type {
  OfferDocument,
  ViabilityCheck,
  recommendations,
  viabilityArea,
} from "./schema";

export const areas = ["economic", "technical", "legal"] as const;

export type Area = (typeof areas)[number];

// Each area of the Viabilidad is a part of its own (ADR 0033).
export const viabilityParts = {
  economic: "economicViability",
  technical: "technicalViability",
  legal: "legalViability",
} as const satisfies Record<Area, OfferPart>;

// The analyst's mapping of a Requisito to the Ficha facts that support it, by path.
export const evidence = z.strictObject({
  requisiteId: id,
  facts: z.array(text).max(20),
});

export type Evidence = z.infer<typeof evidence>;

type ViabilityArea = z.infer<typeof viabilityArea>;
type Verdict = ViabilityArea["verdict"];
type Recommendation = (typeof recommendations)[number];
type AreaCheck = ViabilityCheck & { area: Area };
type Input = {
  tender: PublicTender;
  company: CompanyProfile;
  evidence: Evidence[];
  today: string;
};
type Pending = { pending: { reason: string } };

const pendingQuote = ({ pending }: Pending) => "Pendiente: " + pending.reason;

const amountQuote = (amount: number | Pending) =>
  typeof amount === "number" ? clp(amount) : pendingQuote(amount);

// The calendar day of an instant in Chile, where the tenders close.
export const santiagoDay = (instant: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(
    instant,
  );

const inRange = (amount: number, range: { min: number; max: number }) =>
  range.min <= amount && amount <= range.max ? "met" : "unmet";

type Requisite = PublicTender["requisites"][number];

// The area that weighs a Requisito, from its published category and stage. An
// administrative Requisito of the contract stage, such as a guarantee, is a cost
// of winning the contract, so it goes to the economic area.
const areaOf = ({ category, stage }: Requisite): Area => {
  if (category !== "administrative") return category;

  return stage === "contract" ? "economic" : "legal";
};

// Rules computed in code. Only these can make an area not viable or fully viable.
const rules: ((input: Input) => AreaCheck[])[] = [
  function budgetInRange({ tender, company }) {
    const available = tender.budget.available;
    const range = company.amountRange;
    const status =
      typeof available !== "number" || !range
        ? "pending"
        : inRange(available, range);

    return [
      {
        area: "economic",
        status,
        tender: { path: "budget.available", quote: amountQuote(available) },
        company: companyFact(company, "amountRange"),
      },
    ];
  },
  // The buyer's region is the location the tender publishes. A name that is not
  // one of Chile's regions, or a Ficha without regions, leaves it pending.
  function regionCovered({ tender, company }) {
    const region = tender.general.buyer.region;
    const regions = companyFact(company, "regions");
    const covered = company.regions?.some((candidate) =>
      sameRegion(candidate, region),
    );
    const known = regions && regionCode(region);

    return [
      {
        area: "technical",
        status: covered ? "met" : known ? "unmet" : "pending",
        tender: { path: "general.buyer.region", quote: region },
        company: regions,
      },
    ];
  },
  // A document that expires before the closing is a Pendiente to renew, not a refusal.
  function documentsValid({ tender, company, today }) {
    const closing = tender.schedule.closing;
    const deadline =
      typeof closing === "string" ? santiagoDay(new Date(closing)) : today;
    const cited: Fact = {
      path: "schedule.closing",
      quote: typeof closing === "string" ? closing : pendingQuote(closing),
    };
    const documents = (company.legalDocuments ?? []).flatMap((document) => {
      const fact = companyFact(company, "legalDocuments." + document.id);
      const expired = !!document.expiresOn && document.expiresOn < deadline;

      return fact ? [{ fact, expired }] : [];
    });

    if (documents.length === 0)
      return [
        { area: "legal", status: "pending", tender: cited, company: null },
      ];

    return documents.map(({ fact, expired }) => ({
      area: "legal",
      status: expired ? "pending" : "met",
      tender: cited,
      company: fact,
    }));
  },
];

// A Requisito is published as text, so code cannot tell whether a fact fulfills
// it: it stays pending, citing the Ficha facts the analyst found, for the person
// to confirm.
function requisiteChecks({ tender, company, evidence }: Input) {
  const mapped = new Map(evidence.map((entry) => [entry.requisiteId, entry]));
  const ignored: string[] = [];
  const resolve = (requisiteId: string, paths: string[]) =>
    paths.flatMap((path) => {
      const fact = companyFact(company, path);

      if (!fact) ignored.push(requisiteId + ": " + path);

      return fact ? [fact] : [];
    });
  const checks = tender.requisites.flatMap((requisite) => {
    const entry = mapped.get(requisite.id);

    const facts = resolve(requisite.id, entry?.facts ?? []);

    return (facts.length > 0 ? facts : [null]).map((company): AreaCheck => ({
      area: areaOf(requisite),
      status: "pending",
      tender: {
        path: "requisites." + requisite.id,
        quote: requisite.description,
      },
      company,
    }));
  });
  const published = new Set(tender.requisites.map((requisite) => requisite.id));

  for (const entry of evidence)
    if (!published.has(entry.requisiteId)) ignored.push(entry.requisiteId);

  return { checks, ignored };
}

function verdictOf(checks: ViabilityCheck[]): Verdict {
  if (checks.some((check) => check.status === "unmet")) return "not-viable";

  if (checks.some((check) => check.status === "pending"))
    return "viable-with-pending";

  return "viable";
}

function recommendationFrom(verdicts: Verdict[]): Recommendation {
  if (verdicts.includes("not-viable")) return "decline";

  if (verdicts.includes("viable-with-pending"))
    return "participate-with-pending";

  return "participate";
}

export function assessViability(input: Input) {
  const requisites = requisiteChecks(input);
  const checks = [
    ...rules.flatMap((rule) => rule(input)),
    ...requisites.checks,
  ];
  const areaOf = (area: Area) => {
    const own = checks
      .filter((check) => check.area === area)
      .map(({ status, tender, company }) => ({ status, tender, company }));

    return { verdict: verdictOf(own), checks: own };
  };
  const byArea = {
    economic: areaOf("economic"),
    technical: areaOf("technical"),
    legal: areaOf("legal"),
  } satisfies Record<Area, unknown>;

  return {
    recommendation: recommendationFrom(
      areas.map((area) => byArea[area].verdict),
    ),
    areas: byArea,
    ignored: requisites.ignored,
  };
}

export type Assessment = ReturnType<typeof assessViability>;

// One analyst's assessment: its area's verdict and checks. Evidence for a
// Requisito of another area is ignored, since that area's analyst maps it.
export function assessArea(input: Input, area: Area) {
  const published = new Map(
    input.tender.requisites.map((requisite) => [requisite.id, requisite]),
  );
  const own = (entry: Evidence) => {
    const requisite = published.get(entry.requisiteId);

    return !requisite || areaOf(requisite) === area;
  };
  const assessment = assessViability({
    ...input,
    evidence: input.evidence.filter(own),
  });
  const foreign = input.evidence.flatMap((entry) =>
    own(entry) ? [] : [entry.requisiteId + ": de otra área"],
  );

  return {
    area,
    ...assessment.areas[area],
    ignored: [...assessment.ignored, ...foreign],
  };
}

export type AreaAssessment = ReturnType<typeof assessArea>;

// The analyst drafts the reason. The verdict and citations stay as computed.
export const viabilityPart = (
  assessment: AreaAssessment,
  reason: string,
): ViabilityArea => ({
  verdict: assessment.verdict,
  reason,
  citations: assessment.checks,
});

// The recommendation is computed when the Oferta is read, and only once the
// three areas of the Viabilidad are written (ADR 0033).
export function recommendationOf(data: OfferDocument): Recommendation | null {
  const verdicts = areas.flatMap((area) => {
    const part = data[viabilityParts[area]];

    return part ? [part.verdict] : [];
  });

  return verdicts.length === areas.length ? recommendationFrom(verdicts) : null;
}
