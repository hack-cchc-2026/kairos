import type { OfferDocument } from "@/offers/schema";
import type { AnnexView, technicalView } from "@/offers/view";
import type { PublicTender, ScalarField } from "@/tenders/schema";
import { apuPrice, priceFor } from "@/offers/pricing";
import { clp } from "@/offers/company";

type Annexes = NonNullable<OfferDocument["annexes"]>;
type Technical = NonNullable<OfferDocument["technical"]>;
type Economic = NonNullable<OfferDocument["economic"]>;
type Structure = NonNullable<OfferDocument["apu"]>[string];
type Section = ReturnType<typeof technicalView>[number];
type Pending = { pending: { reason: string } };
export type Cell = string | number | boolean | Pending | undefined;
type Read = (name: string) => string;

export const isPending = (value: Cell): value is Pending =>
  typeof value === "object";

export function shown(value: Cell, type?: ScalarField["type"]) {
  if (value === undefined) return "Sin completar";
  if (isPending(value)) return "Pendiente: " + value.pending.reason;
  if (typeof value === "boolean") return value ? "Sí" : "No";
  return type === "money" && typeof value === "number"
    ? clp(value)
    : String(value);
}

// A typed value from what the person wrote; empty keeps what the Oferta holds.
function parsed(type: ScalarField["type"], raw: string) {
  const value = raw.trim();
  if (value === "") return undefined;
  if (type === "number" || type === "money") return Number(value);
  return type === "boolean" ? value === "true" : value;
}

type Field = AnnexView["fields"][number];
type Table = Extract<Field, { type: "table" }>;
type Rows = Extract<Annexes[string][string], Array<Record<string, Cell>>>;

function readRow(field: Table, prefix: string, read: Read) {
  const entries: Rows[number] = {};
  for (const column of field.columns) {
    const entry = parsed(column.type, read(prefix + "." + column.id));
    if (entry !== undefined) entries[column.id] = entry;
  }
  return entries;
}

function readTable(
  field: Table,
  current: Annexes[string][string] | undefined,
  prefix: string,
  read: Read,
) {
  const rows = Array.isArray(current) ? current : [];
  for (const [index, row] of rows.entries()) {
    Object.assign(row, readRow(field, prefix + "." + index, read));
  }
  const extra = readRow(field, prefix + "." + rows.length, read);
  if (Object.keys(extra).length) rows.push(extra);
  return rows.length ? rows : current;
}

function readField(
  field: Field,
  id: string,
  fields: Annexes[string],
  read: Read,
) {
  const prefix = id + "." + field.id;
  const entry =
    field.type === "table"
      ? readTable(field, fields[field.id], prefix, read)
      : parsed(field.type, read(prefix));
  if (entry !== undefined) fields[field.id] = entry;
}

export function annexesFrom(view: AnnexView[], current: Annexes, read: Read) {
  const value = structuredClone(current);
  for (const { id, fields } of view) {
    const next = value[id] ?? {};
    for (const field of fields) readField(field, id, next, read);
    if (Object.keys(next).length) value[id] = next;
  }
  return value;
}

// The technical offer with each section the person wrote, by section id.
export function technicalFrom(
  view: Section[],
  current: Technical,
  read: Read,
): Technical {
  const written = view.flatMap(({ id }) => {
    const text = read(id).trim();
    return text ? [[id, text] as const] : [];
  });

  return { ...current, ...Object.fromEntries(written) };
}

export function criterionNote({ criterion, guidance }: Section) {
  const answers = criterion
    ? `Responde al Criterio «${criterion.name}» (${criterion.weight} %)`
    : "La licitación no publica el Criterio de esta sección";

  return guidance ? answers + ". " + guidance : answers;
}

// A number the person typed, or null when the field is empty.
function typedNumber(raw: string) {
  const value = Number(raw);
  return raw.trim() && Number.isFinite(value) ? value : null;
}

type Entry = Economic[string];

const toConfirm = (reason: string) => ({
  pending: { role: "bidder" as const, reason },
});

// The Insumo prices the person corrected, each with the kind and unit of the
// structure and the day the person set it.
function correctedPrices(
  structure: Structure,
  entry: Entry | undefined,
  id: string,
  read: Read,
  today: string,
) {
  const prices = { ...entry?.prices };

  for (const supply of structure.supplies) {
    const amount = typedNumber(read(`supply.${id}.${supply.id}`));
    const current = priceFor(supply, entry);
    const same = current && "amount" in current && current.amount === amount;

    if (amount !== null && !same)
      prices[supply.id] = {
        kind: supply.kind,
        unit: supply.unit,
        amount,
        source: { kind: "user", correctedOn: today },
      };
  }

  return prices;
}

// A Partida's confirmed price: the one the person typed, or the one its
// corrected APU computes; pending while neither exists.
function confirmedEntry(
  structure: Structure | undefined,
  entry: Entry | undefined,
  id: string,
  read: Read,
  today: string,
): Entry {
  const typed = typedNumber(read("price." + id));
  const kept =
    entry?.unitPrice ??
    toConfirm(
      "Indica los gastos generales y la utilidad, o el precio unitario.",
    );

  if (!structure) return { ...entry, unitPrice: typed ?? kept };

  const corrected: Entry = {
    unitPrice: kept,
    prices: correctedPrices(structure, entry, id, read, today),
    overheadPct: typedNumber(read("overhead." + id)) ?? entry?.overheadPct,
    profitPct: typedNumber(read("profit." + id)) ?? entry?.profitPct,
  };
  return {
    ...corrected,
    unitPrice: typed ?? apuPrice(structure, corrected) ?? kept,
  };
}

const touched = (id: string, read: Read, structure: Structure | undefined) =>
  typedNumber(read("price." + id)) !== null ||
  (structure?.supplies ?? []).some(
    (supply) => typedNumber(read(`supply.${id}.${supply.id}`)) !== null,
  );

// What the person confirms for each published Partida.
export function economicFrom(
  tender: PublicTender,
  current: Pick<OfferDocument, "apu" | "economic">,
  read: Read,
  today: string,
): Economic {
  const confirmed = tender.items.flatMap(({ id }) => {
    const structure = current.apu?.[id];
    const entry = current.economic?.[id];

    if (!entry && !touched(id, read, structure)) return [];

    return [[id, confirmedEntry(structure, entry, id, read, today)] as const];
  });

  return { ...current.economic, ...Object.fromEntries(confirmed) };
}
