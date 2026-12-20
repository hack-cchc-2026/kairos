import type { TenderDocument } from "./schema";

type ProcedureType = NonNullable<TenderDocument["procedure"]>["type"];

export const regulationArticle = (number: number) =>
  "Reglamento de la Ley N° 19.886, art. " + number;

export const procedureTiers = [
  { type: "L1", fromUtm: 0, minDays: 5 },
  { type: "LE", fromUtm: 100, minDays: 10 },
  { type: "LP", fromUtm: 1000, minDays: 20 },
  { type: "LR", fromUtm: 5000, minDays: 30 },
] as const satisfies readonly {
  type: ProcedureType;
  fromUtm: number;
  minDays: number;
}[];

export const minimumTermArticle = regulationArticle(46);

export const procedureArticle = (type: ProcedureType | undefined) =>
  procedureTiers.some((tier) => tier.type === type)
    ? minimumTermArticle
    : undefined;

export const mandatoryAnalysisArticle = regulationArticle(31);

export const mandatoryAnalysisAboveUtm = 5000;

export const reviewRules = {
  minimumContent: [regulationArticle(41)],
  criteriaTotal: [regulationArticle(55)],
  economicCriterion: [regulationArticle(55)],
  minimumTerm: [minimumTermArticle],
  guarantees: [regulationArticle(52), regulationArticle(121)],
  fineCap: [regulationArticle(136)],
  brandNeutral: [regulationArticle(41)],
} as const;

export const repealedDecree = {
  cited:
    /\b(?:decreto(?:\s+supremo)?|d\.?\s?s\.?)\s*(?:n(?:\.?\s?[°º]|\.|ro\.?)?\s*)?250\b/gi,
  year: "2004",
  issuer: /\bhacienda\b/i,
};

export const repealedRegulation =
  /\b(?:decreto(?:\s+supremo)?|d\.?\s?s\.?)\s*(?:n(?:\.?[°º]|\.|ro\.?)?\s*)?250\b/i;
