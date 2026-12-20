import { expect, it } from "vitest";
import { kai } from "../src/profile/kai";
import { reviewClause, technicalEdit } from "../src/tenders/technical-review";
import {
  technicalDraft,
  scope,
  extension,
  correction,
} from "./technical-fixture";

const draft = technicalDraft("local");
const edit = {
  clauseId: "t1",
  baseRevision: 1,
  text: scope + correction,
  decision: "reject",
} as const;
it("keeps the requirement, origin and historical text separate after a rejection", () => {
  const data = reviewClause(draft, edit, extension);
  expect(data.bases?.technical).toEqual([
    { ...draft.bases.technical[0], text: edit.text },
    ...draft.bases.technical.slice(1),
  ]);
  expect(data.requirement).toEqual(draft.requirement);
  expect(data.previousTender).toEqual(draft.previousTender);
  expect(draft.bases.technical[0].text).toBe(scope);
});
it("accepts only the recorded proposal and refuses forged decisions", () => {
  expect(
    reviewClause(draft, { ...edit, decision: "accept", text: scope }, extension)
      .bases?.technical[0].text,
  ).toBe(extension);
  expect(() => reviewClause(draft, edit, null)).toThrow();
  expect(() =>
    reviewClause(draft, { ...edit, decision: "accept" }, extension),
  ).toThrow();
  expect(() =>
    reviewClause(draft, { ...edit, clauseId: "a1" }, extension),
  ).toThrow();
  for (const invalid of [
    { writer: "user" },
    { text: " " },
    { text: "a\0" },
    { baseRevision: -1 },
    { decision: "approve" },
  ])
    expect(technicalEdit.safeParse({ ...edit, ...invalid }).success).toBe(
      false,
    );
});

it("does not convert a Pendiente or a reference into editable wording", () => {
  const bases = draft.bases;
  if (!bases) throw new Error("Missing fixture");
  const [first] = bases.technical;
  expect(() => reviewClause({}, edit, extension)).toThrow("Aún no hay Bases");
  for (const locked of [
    { ...first, refersTo: "items" as const },
    {
      ...first,
      text: { pending: { role: "legal" as const, reason: "Revisar." } },
    },
  ]) {
    expect(() =>
      reviewClause(
        { bases: { ...bases, technical: [locked] } },
        edit,
        extension,
      ),
    ).toThrow("vinculado");
  }
});

it("sends the buyer to the Bases técnicas, where the review now opens, not to the Ficha", () => {
  const said = kai.instructions.replace(/\s+/g, " ");

  expect(said).toContain(
    "Tell the buyer to open the Bases técnicas and select Revisar Bases técnicas.",
  );
  expect(said).not.toContain("open Ficha");
});

it("keeps a clause edit out of both new and existing conversation documents", () => {
  const instructions = kai.instructions.replace(/\s+/g, " ");
  expect(instructions).toContain(
    "For a clause edit, do not call createDocument or reviseDocument",
  );
});
