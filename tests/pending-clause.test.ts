import { expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { pendingFor, type TenderDocument } from "../src/tenders/schema";
import { fillPendingClause } from "../src/tenders/technical-review";

const [guarantee, fines] = demoTender.bases.administrative;
const data: TenderDocument = {
  ...demoTender,
  bases: {
    ...demoTender.bases,
    administrative: [
      { ...guarantee, text: pendingFor("legal", "Fijar la garantía.") },
      fines,
    ],
  },
};
const edit = {
  clauseId: guarantee.id,
  baseRevision: 3,
  text: "Garantía de fiel cumplimiento del 5% del precio neto, vigente 60 días hábiles después del término.",
};

it("lets the buyer write the wording a legal Pendiente asks for, and nothing else", () => {
  const saved = fillPendingClause(data, edit);

  expect(saved.bases?.administrative[0]).toEqual({
    ...guarantee,
    text: edit.text,
  });
  expect(saved.bases?.administrative[1]).toEqual(fines);
  expect(saved.bases?.technical).toEqual(demoTender.bases.technical);
});

it("refuses a clause that already has wording or does not exist", () => {
  expect(() =>
    fillPendingClause(data, { ...edit, clauseId: fines.id }),
  ).toThrow(expect.objectContaining({ status: 409 }));
  expect(() => fillPendingClause(data, { ...edit, clauseId: "a99" })).toThrow(
    expect.objectContaining({ status: 404 }),
  );
});
