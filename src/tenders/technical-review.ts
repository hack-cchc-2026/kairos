import { z } from "zod";
import { id, text, type TenderDocument } from "./schema";
import { Rejected, applyTenderWrite } from "./rules";
import { isPending } from "./costing";

const wording = text.refine((value) => !value.includes("\0"));
export const proposal = z.strictObject({
  clauseId: id,
  baseRevision: z.number().int().nonnegative(),
  text: wording,
});
export const technicalEdit = proposal.extend({
  decision: z.enum(["edit", "accept", "reject"]),
});
export type TechnicalEdit = z.infer<typeof technicalEdit>;
export type Proposal = z.infer<typeof proposal>;
export type TechnicalClause = NonNullable<
  TenderDocument["bases"]
>["technical"][number];

export function editableClause(data: TenderDocument, clauseId: string) {
  const bases = data.bases;
  if (!bases) throw new Rejected(409, "Aún no hay Bases técnicas.");
  const clause = bases.technical.find((entry) => entry.id === clauseId);
  if (!clause) throw new Rejected(404, "Cláusula no disponible.");
  if (clause.refersTo || !text.safeParse(clause.text).success)
    throw new Rejected(
      409,
      "Revisa el dato pendiente o vinculado en la Ficha.",
    );
  return { bases, clause, original: text.parse(clause.text) };
}

export function reviewClause(
  data: TenderDocument,
  edit: TechnicalEdit,
  pending: string | null,
) {
  const { bases, clause, original } = editableClause(data, edit.clauseId);
  if (!pending && edit.decision !== "edit")
    throw new Rejected(409, "No hay una propuesta pendiente.");
  if (edit.decision === "accept" && edit.text !== original)
    throw new Rejected(409, "Para aceptar, descarta primero tu edición local.");
  const revised = edit.decision === "accept" ? pending : edit.text;
  const technical = bases.technical.map((entry) =>
    entry === clause ? { ...clause, text: wording.parse(revised) } : entry,
  );
  return applyTenderWrite({ status: "draft", data }, "user", {
    part: "bases",
    value: { ...bases, technical },
  });
}

// The buyer writes the wording a Pendiente of the Bases asks for. Only a
// pending clause qualifies: saved wording goes through the review above, and
// a clause that refers to structured data never gets its own value.
export function fillPendingClause(data: TenderDocument, fill: Proposal) {
  const bases = data.bases;
  if (!bases) throw new Rejected(409, "Aún no hay Bases.");
  const parts = ["technical", "administrative"] as const;
  const part = parts.find((key) =>
    bases[key].some((entry) => entry.id === fill.clauseId),
  );
  if (!part) throw new Rejected(404, "Cláusula no disponible.");
  const clauses = bases[part].map((entry) => {
    if (entry.id !== fill.clauseId) return entry;
    if (entry.refersTo || !isPending(entry.text))
      throw new Rejected(
        409,
        "La cláusula ya tiene texto. Revísala en las Bases.",
      );
    return { ...entry, text: wording.parse(fill.text) };
  });
  return applyTenderWrite({ status: "draft", data }, "user", {
    part: "bases",
    value: { ...bases, [part]: clauses },
  });
}
