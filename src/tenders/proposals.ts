import { z } from "zod";
import { guarantees } from "./obligations";
import type { Finding } from "./passages";
import { previousWeights } from "./prepare-bases";
import { reviewTender } from "./review";
import { Rejected, applyTenderWrite } from "./rules";
import type { TenderDocument, TenderWrite } from "./schema";
import { findingKey } from "./urgent-actions";

type Criteria = NonNullable<TenderDocument["criteria"]>;

export type Proposal = {
  key: string;
  finding: string;
  before: string;
  after: string;
  // Datum paths of the reference the correction comes from.
  source: string;
  reference: string[];
};

export const proposalDecision = z.strictObject({
  baseRevision: z.number().int().nonnegative(),
  key: z.string().min(1).max(200),
  decision: z.enum(["accept", "reject"]),
});
export type ProposalDecision = z.infer<typeof proposalDecision>;

const weightsText = (items: Criteria["items"]) =>
  items.map((item) => item.name + " " + item.weight + " %").join(", ");

// The approved matrix of the previous Licitación corrects weights that do
// not add up to 100, when each Criterio maps to one previous weight.
function weightCorrection(data: TenderDocument) {
  const items = data.criteria?.items ?? [];
  const weights = previousWeights(data);
  if (!weights || !items.length) return;
  const corrected = items.map((item) => ({
    ...item,
    weight: weights[keyOf(item.id)] ?? Number.NaN,
  }));
  if (corrected.some((item) => Number.isNaN(item.weight))) return;
  return {
    items: corrected,
    reference: (data.previousTender?.criteria ?? []).map(
      (_, index) => "previousTender.criteria." + index + ".weight",
    ),
  };
}

const keyOf = (criterionId: string) =>
  z
    .enum(["economic", "experience", "technical"])
    .catch("economic")
    .parse(criterionId.replace(/^c-/u, ""));

type Correction = { proposal: Proposal; write: TenderWrite };

function matrixProposal(data: TenderDocument, finding: Finding): Correction[] {
  const correction = weightCorrection(data);
  if (!correction || !data.criteria) return [];
  return [
    {
      proposal: {
        key: findingKey(finding),
        finding: finding.description,
        before: weightsText(data.criteria.items),
        after: weightsText(correction.items),
        source: "Matriz de la Licitación anterior",
        reference: correction.reference,
      },
      write: {
        part: "criteria",
        value: { ...data.criteria, items: correction.items },
      },
    },
  ];
}

type Bases = NonNullable<TenderDocument["bases"]>;
type Clause = Bases["administrative"][number];

// Only an entire, unconditional waiver written as a plain requirement is editable.
function editableWaiver(clause: Clause) {
  return (
    clause.origin.kind === "requirement" &&
    !clause.origin.stated &&
    !clause.refersTo &&
    typeof clause.text === "string" &&
    /^No se (?:exige|exigirá) (?:una )?garantía de fiel cumplimiento[.]?$/iu.test(
      clause.text,
    )
  );
}

function explicitBond(text: Clause["text"]): text is string {
  return (
    typeof text === "string" &&
    /^El adjudicado (?:deberá entregar|entrega) una garantía de fiel cumplimiento por el [0-9]+(?:,[0-9]+)?\s*% del precio (?:neto |total )?del contrato[.]?$/iu.test(
      text,
    )
  );
}

function guaranteeProposal(
  data: TenderDocument,
  bases: Bases,
  finding: Finding,
): Correction[] {
  const reference = finding.citations.map((c) => c.path);
  const [required, waived] = reference.map((path) =>
    bases.administrative.find(
      (clause) => path === "bases.administrative." + clause.id + ".text",
    ),
  );
  if (
    !required ||
    !waived ||
    !editableWaiver(waived) ||
    !explicitBond(required.text)
  )
    return [];
  const after = required.text;
  const value = {
    ...bases,
    administrative: bases.administrative.map((clause) =>
      clause === waived ? { ...clause, text: after } : clause,
    ),
  };
  // A competing amount or another ambiguous obligation still needs Legal.
  if (guarantees({ ...data, bases: value }).length) return [];
  return [
    {
      proposal: {
        key: "guarantee:" + required.id + ":" + waived.id,
        finding: finding.description,
        before: finding.citations[1].quote,
        after,
        source:
          "Bases administrativas, cláusulas " + required.id + " y " + waived.id,
        reference,
      },
      write: { part: "bases", value },
    },
  ];
}

function corrections(data: TenderDocument, now: Date) {
  return reviewTender(data, now).flatMap((finding): Correction[] => {
    if (
      finding.severity === "blocking" &&
      finding.id.startsWith("criteria-total")
    )
      return matrixProposal(data, finding);
    if (data.bases && finding.id.startsWith("guarantee-"))
      return guaranteeProposal(data, data.bases, finding);
    return [];
  });
}

// A rejected proposal is recorded as key|after and is never offered again
// for the same correction.
export function proposalsFor(
  data: TenderDocument,
  rejected: ReadonlySet<string>,
  now: Date,
): Proposal[] {
  return corrections(data, now).flatMap(({ proposal }) =>
    rejected.has(proposal.key + "|" + proposal.after) ? [] : [proposal],
  );
}

// Applies only the accepted correction, then reviews the draft again so the
// stored Hallazgos match it.
export function acceptProposal(data: TenderDocument, key: string, now: Date) {
  const found = corrections(data, now).find(
    (entry) => entry.proposal.key === key,
  );
  if (!found)
    throw new Rejected(
      409,
      "La propuesta ya no aplica. Vuelve a abrir la revisión.",
    );
  const corrected = applyTenderWrite(
    { status: "draft", data },
    "user",
    found.write,
  );
  return applyTenderWrite(
    { status: "draft", data: corrected },
    "consistency-reviewer",
    {
      part: "findings",
      value: reviewTender(corrected, now),
    },
  );
}

export function proposalOf(data: TenderDocument, key: string, now: Date) {
  return corrections(data, now).find((entry) => entry.proposal.key === key)
    ?.proposal;
}
