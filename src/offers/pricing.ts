import { apuUnitPrice, lineTotal } from "../tenders/apu";
import type { PublicTender } from "../tenders/schema";
import { clp } from "./company";
import type { OfferDocument } from "./schema";

type Priced = Pick<OfferDocument, "apu" | "economic">;
type Structure = NonNullable<OfferDocument["apu"]>[string];
type Supply = Structure["supplies"][number];
type Entry = NonNullable<OfferDocument["economic"]>[string];

export const sameUnit = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// The price of an Insumo, while it was set for the Insumo's current kind and
// unit: a daily wage never prices an hourly Insumo (ADR 0024 and 0033).
export function priceFor(supply: Supply, entry: Entry | undefined) {
  const price = entry?.prices?.[supply.id];

  if (!price || "pending" in price) return price;

  return price.kind === supply.kind && sameUnit(price.unit, supply.unit)
    ? price
    : undefined;
}

const millionth = (value: number) => Math.round(value * 1e6) / 1e6;

// What each Insumo takes for the whole Partida: its yield times the quantity
// the buyer published, in the Insumo's unit, with the volume its load moves
// and the direct cost at its current price. The published quantity stays as
// it is, and nothing is forecast while it is pending. Rounded to a millionth,
// so 0,2 h/m × 750,9 m reads 150,18 h (ADR 0054 and 0058).
export function forecastConsumption(
  structure: Structure,
  quantity: PublicTender["items"][number]["quantity"],
  entry?: Entry,
) {
  if (typeof quantity !== "number") return [];

  return structure.supplies.map((supply) => {
    const amount = millionth(supply.yield * quantity);
    const price = priceFor(supply, entry);

    return {
      id: supply.id,
      description: supply.description,
      unit: supply.unit,
      amount,
      load: supply.load
        ? {
            amount: millionth(amount * supply.load.amount),
            unit: supply.load.unit,
          }
        : null,
      cost:
        price && "amount" in price ? Math.round(amount * price.amount) : null,
    };
  });
}

// The unit price the APU computes from its structure and prices, or null while
// an Insumo, the gastos generales or the utilidad has no value.
export function apuPrice(
  structure: Structure | undefined,
  entry: Entry | undefined,
) {
  const overheadPct = entry?.overheadPct;
  const profitPct = entry?.profitPct;

  if (!structure || overheadPct === undefined || profitPct === undefined)
    return null;

  return apuUnitPrice({
    supplies: structure.supplies.map((supply) => ({
      yield: supply.yield,
      price: priceFor(supply, entry) ?? { pending: null },
    })),
    overheadPct,
    profitPct,
  });
}

function priceOf(structure: Structure | undefined, entry: Entry | undefined) {
  const proposed = apuPrice(structure, entry);
  const unitPrice = entry?.unitPrice;

  return typeof unitPrice === "number"
    ? { apuPrice: proposed, unitPrice, confirmed: true }
    : { apuPrice: proposed, unitPrice: proposed, confirmed: false };
}

// Each published Partida with its price: the one the person confirmed, or the
// one its APU computes until then. The Oferta cannot add or drop a Partida.
export function economicLines(tender: PublicTender, data: Priced = {}) {
  return tender.items.map((item) => {
    const price = priceOf(data.apu?.[item.id], data.economic?.[item.id]);
    const total =
      price.unitPrice !== null && typeof item.quantity === "number"
        ? lineTotal(price.unitPrice, item.quantity)
        : null;

    return { ...item, ...price, total };
  });
}

export type EconomicLine = ReturnType<typeof economicLines>[number];

// The sum of the Partidas' totals, or null while one has no price.
export function economicTotal(lines: EconomicLine[]) {
  let total = 0;

  for (const line of lines) {
    if (line.total === null) return null;
    total += line.total;
  }

  return total;
}

// Under half of the budget, an offer risks being judged temeraria.
const LOW_SHARE = 0.5;

export function calibration(total: number, available: unknown) {
  if (typeof available !== "number") return [];

  if (total > available)
    return [
      `El total supera el Presupuesto disponible (${clp(available)}) en ${clp(total - available)}.`,
    ];

  if (total < available * LOW_SHARE)
    return [
      `El total queda bajo la mitad del Presupuesto disponible (${clp(available)}). Revisá que la oferta no resulte temeraria.`,
    ];

  return [];
}
