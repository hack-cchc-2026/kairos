import { z } from "zod";
import { day, id, money, supplyKind, text, uniqueIds } from "../tenders/schema";

export const COMPANY_SCHEMA_VERSION = 1;

export const identity = z.strictObject({
  legalName: text,
  rut: text,
  legalRepresentative: text,
  phone: text,
});

// Ficha de empresa: what the Proveedor declares once. A part it has not declared stays absent.
export const companyProfile = z
  .strictObject({
    identity: identity.partial(),
    amountRange: z
      .strictObject({ min: money, max: money })
      .refine((range) => range.min <= range.max, "El mínimo supera al máximo."),
    regions: z.array(text),
    experience: uniqueIds(
      z.strictObject({
        id,
        client: text,
        service: text,
        amount: money,
        finishedOn: day,
      }),
    ),
    machinery: uniqueIds(
      z.strictObject({
        id,
        equipment: text,
        quantity: z.int().positive(),
        owned: z.boolean(),
      }),
    ),
    legalDocuments: uniqueIds(
      z.strictObject({ id, name: text, expiresOn: day.optional() }),
    ),
    // What the company pays per unit of an Insumo, such as a day of labor or
    // an hour of its own machinery. The offer-estimator prices with it.
    costs: uniqueIds(
      z.strictObject({
        id,
        kind: supplyKind,
        description: text,
        unit: text,
        amount: money,
      }),
    ),
  })
  .partial();

export type CompanyProfile = z.infer<typeof companyProfile>;

const regionKey = (region: string) =>
  region
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .replace(/^region\s+(del?\s+)?/, "")
    .replace(/^la\s+/, "")
    .trim();

// Chile's regions under the names people write for them, after regionKey.
const regionAliases = {
  AP: ["arica y parinacota"],
  TA: ["tarapaca"],
  AN: ["antofagasta"],
  AT: ["atacama"],
  CO: ["coquimbo"],
  VS: ["valparaiso"],
  RM: ["metropolitana", "metropolitana de santiago", "santiago"],
  LI: ["libertador general bernardo o'higgins", "o'higgins", "ohiggins"],
  ML: ["maule"],
  NB: ["nuble"],
  BI: ["biobio", "bio bio"],
  AR: ["araucania"],
  LR: ["los rios"],
  LL: ["los lagos"],
  AI: ["aysen", "aysen del general carlos ibanez del campo", "aisen"],
  MA: ["magallanes", "magallanes y de la antartica chilena"],
};

const regionCodes = new Map(
  Object.entries(regionAliases).flatMap(([code, names]) =>
    names.map((name) => [name, code]),
  ),
);

// The code of one of Chile's regions, or null for a name that is not one.
export const regionCode = (region: string) =>
  regionCodes.get(regionKey(region)) ?? null;

// "Región Metropolitana de Santiago", "region metropolitana" and "Metropolitana" name the same region.
export const sameRegion = (a: string, b: string) =>
  (regionCode(a) ?? regionKey(a)) === (regionCode(b) ?? regionKey(b));

// A cited datum: where it lives and its exact wording.
export type Fact = { path: string; quote: string };

export const clp = (amount: number) =>
  "CLP " + new Intl.NumberFormat("es-CL").format(amount);

function entry<T extends { id: string }>(
  list: T[] | undefined,
  key: string | undefined,
  quote: (item: T) => string,
) {
  const item = list?.find((candidate) => candidate.id === key);

  return item ? quote(item) : null;
}

const identityKeys = identity.keyof();

const quotes = {
  identity: (profile, key) => {
    const field = identityKeys.safeParse(key);

    return field.success ? (profile.identity?.[field.data] ?? null) : null;
  },
  amountRange: ({ amountRange }, key) =>
    amountRange && key === undefined
      ? `Entre ${clp(amountRange.min)} y ${clp(amountRange.max)}`
      : null,
  regions: ({ regions }, key) =>
    regions?.length && key === undefined ? regions.join(", ") : null,
  experience: (profile, key) =>
    entry(
      profile.experience,
      key,
      (work) =>
        `${work.service} para ${work.client}, ${clp(work.amount)}, terminado el ${work.finishedOn}`,
    ),
  machinery: (profile, key) =>
    entry(
      profile.machinery,
      key,
      (machine) =>
        `${machine.equipment}: ${machine.quantity}, ${machine.owned ? "propia" : "arrendada"}`,
    ),
  costs: (profile, key) =>
    entry(
      profile.costs,
      key,
      (cost) => `${cost.description}: ${clp(cost.amount)} por ${cost.unit}`,
    ),
  legalDocuments: (profile, key) =>
    entry(profile.legalDocuments, key, (document) =>
      document.expiresOn
        ? `${document.name}, vence el ${document.expiresOn}`
        : `${document.name}, sin vencimiento`,
    ),
} satisfies Record<
  keyof CompanyProfile,
  (profile: CompanyProfile, key: string | undefined) => string | null
>;

const parts = companyProfile.keyof();

// Resolves a path such as "experience.e1" to its quote, or null when the Ficha does not hold it.
export function companyFact(
  profile: CompanyProfile,
  path: string,
): Fact | null {
  const [name, key, ...rest] = path.split(".");
  const part = parts.safeParse(name);

  if (!part.success || rest.length > 0) return null;

  const quote = quotes[part.data](profile, key);

  return quote ? { path, quote } : null;
}
