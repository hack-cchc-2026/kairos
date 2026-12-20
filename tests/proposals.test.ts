import {
  conflictingBases,
  requiredBond,
  waivedBond,
} from "./guarantee-conflict";
import { expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { acceptProposal, proposalsFor } from "../src/tenders/proposals";
import { reviewTender } from "../src/tenders/review";
import type { TenderDocument } from "../src/tenders/schema";

const now = new Date("2026-12-18T09:00:00-03:00");
const [economic, experience, technical] = demoTender.criteria.items;
// K15: the weights add up to 95 and the approved matrix of the previous
// Licitación is available as the reference.
const short: TenderDocument = {
  ...demoTender,
  previousTender: {
    ...demoTender.previousTender,
    criteria: [
      { name: "Oferta económica", weight: 60 },
      { name: "Experiencia", weight: 25 },
      { name: "Propuesta técnica", weight: 15 },
    ],
  },
  criteria: {
    ...demoTender.criteria,
    items: [economic, { ...experience, weight: 20 }, technical],
  },
};

it("proposes one cited correction per blocking finding it can resolve", () => {
  const [proposal, ...rest] = proposalsFor(short, new Set(), now);

  expect(rest).toEqual([]);
  expect(proposal).toMatchObject({
    key: "criteria-total:criteria.items",
    before: "Oferta económica 60 %, Experiencia 20 %, Propuesta técnica 15 %",
    after: "Oferta económica 60 %, Experiencia 25 %, Propuesta técnica 15 %",
  });
  expect(proposal.reference).toEqual([
    "previousTender.criteria.0.weight",
    "previousTender.criteria.1.weight",
    "previousTender.criteria.2.weight",
  ]);
  expect(proposalsFor(demoTender, new Set(), now)).toEqual([]);
});

it("accepting applies only that change and clears its finding", () => {
  const [proposal] = proposalsFor(short, new Set(), now);
  const accepted = acceptProposal(short, proposal.key, now);

  expect(accepted.criteria?.items.map((item) => item.weight)).toEqual([
    60, 25, 15,
  ]);
  const { findings, ...rest } = accepted;
  expect({ ...rest, criteria: short.criteria }).toEqual(short);
  // The accepted change is reviewed again: its Hallazgo is gone.
  expect(findings?.some((f) => f.id.startsWith("criteria-total"))).toBe(false);
  expect(
    reviewTender(accepted, now).some((f) => f.id.startsWith("criteria-total")),
  ).toBe(false);
  expect(proposalsFor(accepted, new Set(), now)).toEqual([]);
});

it("a rejected proposal is not offered again, and an unknown one cannot be accepted", () => {
  const [proposal] = proposalsFor(short, new Set(), now);
  expect(
    proposalsFor(short, new Set([proposal.key + "|" + proposal.after]), now),
  ).toEqual([]);
  expect(() => acceptProposal(demoTender, proposal.key, now)).toThrow(
    expect.objectContaining({ status: 409 }),
  );
});

it("cites both guarantee clauses and changes only the plain waiver on acceptance", () => {
  const draft = { ...short, bases: conflictingBases() };
  const proposals = proposalsFor(draft, new Set(), now);
  expect(proposals).toHaveLength(2);
  const key = "guarantee:a1:a3";
  expect(proposals).toContainEqual(
    expect.objectContaining({
      key,
      before: waivedBond,
      after: requiredBond,
      reference: [
        "bases.administrative.a1.text",
        "bases.administrative.a3.text",
      ],
    }),
  );
  const accepted = acceptProposal(draft, key, now);
  expect(accepted.bases).toEqual(conflictingBases(requiredBond));
  expect(accepted.criteria).toEqual(short.criteria);
  expect(accepted.findings?.map((f) => f.id)).not.toContain("guarantee-1");
  expect(proposalsFor(accepted, new Set(), now).map((p) => p.key)).toEqual([
    "criteria-total:criteria.items",
  ]);
  expect(() => acceptProposal(accepted, key, now)).toThrow(
    expect.objectContaining({ status: 409 }),
  );
});

it("keeps ambiguous amounts, qualified waivers and sourced clauses for Legal", () => {
  const sourced = conflictingBases();
  sourced.administrative[2].origin = { kind: "previous-tender" };
  for (const bases of [
    sourced,
    conflictingBases(requiredBond.replace("5%", "10%")),
    conflictingBases(waivedBond + " Las multas siguen vigentes."),
    conflictingBases(
      "No se exigirá garantía de fiel cumplimiento para compras menores.",
    ),
  ]) {
    const draft = { ...demoTender, bases };
    expect(reviewTender(draft, now)).toContainEqual(
      expect.objectContaining({
        role: "legal",
        severity: "warning",
        id: "guarantee-1",
      }),
    );
    expect(proposalsFor(draft, new Set(), now)).toEqual([]);
  }
});

it("declines the waiver edit if a third clause still disputes the amount", () => {
  const bases = conflictingBases();
  bases.administrative.push({
    ...bases.administrative[0],
    id: "a4",
    text: requiredBond.replace("5%", "10%"),
  });
  expect(proposalsFor({ ...demoTender, bases }, new Set(), now)).toEqual([]);
});

it("never turns a historical mention into a new guarantee requirement", () => {
  const bases = conflictingBases();
  bases.administrative[0].text =
    "La garantía de fiel cumplimiento del contrato anterior era del 5% del precio neto del contrato.";
  const data = { ...demoTender, bases };
  expect(reviewTender(data, now)).toContainEqual(
    expect.objectContaining({ id: "guarantee-1", role: "legal" }),
  );
  expect(proposalsFor(data, new Set(), now)).toEqual([]);
});
