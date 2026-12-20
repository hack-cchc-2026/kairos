import { z } from "zod";
import {
  id,
  publicTenderSchema,
  text,
  uniqueIds,
  type PublicTender,
} from "../tenders/schema";
import { Rejected } from "../tenders/rules";
import { companyProfile } from "./company";
import { offerDocument, offerParts, type OfferDocument } from "./schema";
import { economicLines, economicTotal } from "./pricing";

export const reportInput = z.strictObject({
  findings: uniqueIds(
    z.strictObject({
      id,
      severity: z.enum(["admissibility", "warning"]),
      description: text,
      paths: z.array(z.string().min(1).max(256)).min(1).max(8),
    }),
  ).max(30),
});
const common = { revision: z.int().nonnegative(), tender: publicTenderSchema };
export const material = z.discriminatedUnion("part", [
  z.strictObject({
    ...common,
    part: z.literal("buyerReview"),
    offer: z.strictObject({
      annexes: offerParts.annexes.optional(),
      technical: offerParts.technical.optional(),
      economic: z.array(
        z.strictObject({
          id,
          unitPrice: z.number().nullable(),
          total: z.number().nullable(),
        }),
      ),
      total: z.number().nullable(),
    }),
  }),
  z.strictObject({
    ...common,
    part: z.literal("bidderReview"),
    company: companyProfile,
    offer: offerDocument.omit({ buyerReview: true, bidderReview: true }),
  }),
]);
export type Material = z.infer<typeof material>;
export function committeeOffer(tender: PublicTender, data: OfferDocument) {
  const lines = economicLines(tender, data).map((line) =>
    line.confirmed ? line : { ...line, unitPrice: null, total: null },
  );
  return {
    annexes: data.annexes,
    technical: data.technical,
    economic: lines.map(({ id, unitPrice, total }) => ({
      id,
      unitPrice,
      total,
    })),
    total: economicTotal(lines),
  };
}
export function companyOffer(parts: OfferDocument) {
  return offerDocument
    .omit({ buyerReview: true, bidderReview: true })
    .strip()
    .parse(parts);
}

function invalid(path: string, message: string): never {
  throw new Rejected(422, "Corrige la evidencia del Hallazgo.", [
    { path, message },
  ]);
}

const json = z.json();
const container = z.union([z.array(json), z.record(z.string(), json)]);
function resolve(root: z.infer<typeof json>, path: string) {
  let node = root;
  for (const key of path.split(".")) {
    const branch = container.safeParse(node);
    if (!branch.success) return invalid(path, "La ruta no existe.");
    const value = new Map<string, z.infer<typeof json>>(
      Object.entries(branch.data),
    ).get(key);
    if (value === undefined) return invalid(path, "La ruta no existe.");
    node = value;
  }
  const literal = z.string().safeParse(node);
  return { path, quote: literal.success ? literal.data : JSON.stringify(node) };
}

function admissions(tender: PublicTender) {
  const paths = new Set(
    tender.requisites.map((_, i) => "tender.requisites." + i),
  );
  tender.annexes.forEach((annex, i) =>
    annex.fields.forEach((field, j) => {
      if (field.required) paths.add(`tender.annexes.${i}.fields.${j}`);
    }),
  );
  return paths;
}

export function reviewOf(
  snapshot: Material,
  input: z.infer<typeof reportInput>,
) {
  const { revision, part, ...visible } = snapshot;
  const root = json.parse(JSON.parse(JSON.stringify(visible)));
  const allowed = admissions(snapshot.tender);
  const findings = input.findings.map(({ paths, ...finding }) => {
    const evidence = paths.map((path) => resolve(root, path));
    if (finding.severity === "admissibility") {
      if (part !== "buyerReview")
        invalid(paths[0], "Solo el comité informa sobre admisibilidad.");
      if (!paths.some((path) => allowed.has(path)))
        invalid(paths[0], "Cita el Requisito o el campo obligatorio completo.");
    }
    return { ...finding, evidence };
  });
  return { revision, findings };
}
