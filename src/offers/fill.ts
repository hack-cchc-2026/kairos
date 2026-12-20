import { z } from "zod";
import { findPending } from "../tenders/rules";
import { id, text, type PublicTender } from "../tenders/schema";
import { identity, type CompanyProfile } from "./company";
import type { OfferDocument } from "./schema";

type Annexes = NonNullable<OfferDocument["annexes"]>;
type AnnexValue = Annexes[string][string];
type Cell = Extract<AnnexValue, unknown[]>[number][string];

const lists = ["experience", "machinery", "legalDocuments"] as const;
// A single field takes a fact of the company's identity. A price, a term or a
// declaration is the person's to give, so no other Ficha value fills one.
const identityPaths = identity
  .keyof()
  .options.map((key) => `identity.${key}` as const);

// How the offer-writer fills one Anexo field: an identity fact of the Ficha,
// one row per Ficha item, or a Pendiente the person resolves. It never carries
// a literal value.
export const annexFill = z.discriminatedUnion("from", [
  z.strictObject({
    from: z.literal("ficha"),
    annexId: id,
    fieldId: id,
    path: z.enum(identityPaths),
  }),
  z.strictObject({
    from: z.literal("ficha-rows"),
    annexId: id,
    fieldId: id,
    list: z.enum(lists),
    ids: z.array(id).optional(),
    columns: z.record(id, text),
  }),
  z.strictObject({
    from: z.literal("pending"),
    annexId: id,
    fieldId: id,
    reason: text,
  }),
]);

export type AnnexFill = z.infer<typeof annexFill>;

const scalar = z.union([z.string(), z.number(), z.boolean()]);
const list = z.array(z.unknown());
const record = z.record(z.string(), z.unknown());
const item = z.looseObject({ id: z.string() });

function child(node: unknown, key: string): unknown {
  const items = list.safeParse(node);

  if (items.success)
    return items.data.find((entry) => item.safeParse(entry).data?.id === key);

  const fields = record.safeParse(node);

  return fields.success && Object.hasOwn(fields.data, key)
    ? fields.data[key]
    : undefined;
}

// A scalar of the Ficha by path; list items are named by their id ("experience.e1.amount").
export function companyValue(profile: CompanyProfile, path: string) {
  return scalar.safeParse(path.split(".").reduce<unknown>(child, profile)).data;
}

const pending = (reason: string) => ({
  pending: { role: "bidder" as const, reason },
});

const fromFicha = (company: CompanyProfile, path: string): Cell =>
  companyValue(company, path) ??
  pending("La Ficha de empresa no tiene " + path + ".");

function valueOf(fill: AnnexFill, company: CompanyProfile): AnnexValue {
  if (fill.from === "pending") return pending(fill.reason);

  if (fill.from === "ficha") return fromFicha(company, fill.path);

  const ids = fill.ids ?? (company[fill.list] ?? []).map((entry) => entry.id);

  if (ids.length === 0)
    return pending("La Ficha de empresa no tiene " + fill.list + ".");

  return ids.map((itemId) =>
    Object.fromEntries(
      Object.entries(fill.columns).map(([column, key]) => [
        column,
        fromFicha(company, `${fill.list}.${itemId}.${key}`),
      ]),
    ),
  );
}

const complete = (value: AnnexValue | undefined) =>
  value !== undefined &&
  !(Array.isArray(value) && value.length === 0) &&
  findPending(value).length === 0;

// A field keeps a complete value; a new fill replaces a Pendiente, an empty
// table or an empty field.
function settle(
  kept: AnnexValue | undefined,
  fill: AnnexFill | undefined,
  company: CompanyProfile,
) {
  if (!fill || complete(kept)) return kept;

  if (fill.fieldId === "rut-representante" && fill.from === "ficha")
    return pending("Completa el RUT del representante legal en Oferta.");

  return valueOf(fill, company);
}

type FillInput = {
  tender: PublicTender;
  company: CompanyProfile;
  current: Annexes;
  fills: AnnexFill[];
};

// Fills the Anexos in the published format. A value already filled stays, so a
// correction by the person survives; a Pendiente gives way to a new fill. A
// field nobody fills stays absent, and sending reports it as missing.
export function fillAnnexes({ tender, company, current, fills }: FillInput) {
  const byField = new Map(
    fills.map((fill) => [`${fill.annexId}.${fill.fieldId}`, fill]),
  );
  const annexes: Annexes = {};

  for (const annex of tender.annexes) {
    annexes[annex.id] = {};

    for (const field of annex.fields) {
      const key = `${annex.id}.${field.id}`;
      const fill = byField.get(key);
      byField.delete(key);

      const value = settle(current[annex.id]?.[field.id], fill, company);

      if (value !== undefined) annexes[annex.id][field.id] = value;
    }
  }

  return { annexes, problems: [...byField.keys()] };
}
