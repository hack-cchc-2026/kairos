import { z } from "zod";
import { day, id, money, pendingFor, type TenderDocument } from "./schema";

type Costing = NonNullable<TenderDocument["costing"]>;
type Items = NonNullable<TenderDocument["items"]>;
type Apu = Costing["apu"][string];
type PreviousTender = NonNullable<TenderDocument["previousTender"]>;
type Supply = Apu["supplies"][number];

export type Pending = Exclude<Costing["referenceBudget"], number>;

type Price = Exclude<Supply["price"], Pending>;

export type WebPrice = {
  amount: number;
  source: Extract<Price["source"], { kind: "web" }>;
};

export type PriceSearchResult =
  | { status: "found"; price: WebPrice }
  | { status: "not-found" }
  | { status: "failed" };

export type ItemCost = {
  id: string;
  unitPrice: number | Pending;
  total: number | Pending;
};

const pendingShape = z.object({ pending: z.object({}) });

export const isPending = <T>(value: T | Pending): value is Pending =>
  pendingShape.safeParse(value).success;

export const procurement = (reason: string) =>
  pendingFor("procurement", reason);

type Decimal = { units: bigint; scale: bigint };

function decimal(value: number): Decimal {
  const [digits, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = digits.split(".");
  const shift = Number(exponent) - fraction.length;
  const units = BigInt(whole + fraction);

  return shift < 0
    ? { units, scale: 10n ** BigInt(-shift) }
    : { units: units * 10n ** BigInt(shift), scale: 1n };
}

const times = (first: Decimal, second: Decimal): Decimal => ({
  units: first.units * second.units,
  scale: first.scale * second.scale,
});

function sum(values: Decimal[]): Decimal {
  const scale = values.reduce(
    (largest, value) => (value.scale > largest ? value.scale : largest),
    1n,
  );

  return {
    units: values.reduce(
      (total, value) => total + value.units * (scale / value.scale),
      0n,
    ),
    scale,
  };
}

const halfUp = (numerator: bigint, denominator: bigint) =>
  (2n * numerator + denominator) / (2n * denominator);

const tooLarge = procurement(
  "El monto supera el máximo que se puede registrar en CLP. Revisa cantidades y precios.",
);

const pesos = (amount: bigint): number | Pending =>
  amount > BigInt(Number.MAX_SAFE_INTEGER) ? tooLarge : Number(amount);

function unitPrice(apu: Apu | undefined): number | Pending {
  if (!apu) return procurement("La Partida no tiene APU.");

  const missing = apu.supplies.flatMap((supply) =>
    "pending" in supply.price ? [supply.description] : [],
  );

  if (missing.length > 0)
    return procurement("Falta el precio de: " + missing.join(", ") + ".");

  const direct = sum(
    apu.supplies.flatMap((supply) =>
      "pending" in supply.price
        ? []
        : [times(decimal(supply.yield), decimal(supply.price.amount))],
    ),
  );
  const markup = sum([
    decimal(100),
    decimal(apu.overheadPct),
    decimal(apu.profitPct),
  ]);
  const price = times(direct, markup);

  return pesos(halfUp(price.units, 100n * price.scale));
}

function totalOf(
  unit: number | Pending,
  quantity: Items[number]["quantity"],
): number | Pending {
  if (isPending(unit)) return unit;

  if (isPending(quantity)) return quantity;

  const total = times(decimal(unit), decimal(quantity));

  return pesos(halfUp(total.units, total.scale));
}

export function itemCosts(items: Items, apu: Costing["apu"]): ItemCost[] {
  return items.map((item) => {
    const unit = unitPrice(apu[item.id]);

    return {
      id: item.id,
      unitPrice: unit,
      total: totalOf(unit, item.quantity),
    };
  });
}

function referenceBudget(costs: ItemCost[]): number | Pending {
  if (costs.length === 0)
    return procurement("La Licitación no tiene Partidas.");

  const missing = costs.flatMap((cost) =>
    isPending(cost.total) ? [cost.id] : [],
  );

  if (missing.length > 0)
    return procurement(
      "Faltan los totales de las Partidas " + missing.join(", ") + ".",
    );

  return pesos(
    costs.reduce(
      (sum, cost) => (isPending(cost.total) ? sum : sum + BigInt(cost.total)),
      0n,
    ),
  );
}

export function costingOf(items: Items, apu: Costing["apu"]): Costing {
  return { apu, referenceBudget: referenceBudget(itemCosts(items, apu)) };
}

export const priceCorrection = z.strictObject({
  itemId: id,
  supply: z.number().int().nonnegative(),
  amount: money,
  correctedOn: day,
});

export type PriceCorrection = z.infer<typeof priceCorrection>;

export function correctPrice(
  items: Items,
  costing: Costing,
  correction: PriceCorrection,
): Costing | undefined {
  const apu: Apu | undefined = costing.apu[correction.itemId];

  if (!apu || correction.supply >= apu.supplies.length) return undefined;

  const price = {
    amount: correction.amount,
    source: { kind: "user" as const, correctedOn: correction.correctedOn },
  };
  const supplies = apu.supplies.map((supply, index) =>
    index === correction.supply ? { ...supply, price } : supply,
  );

  return costingOf(items, {
    ...costing.apu,
    [correction.itemId]: { ...apu, supplies },
  });
}

export const AWARD_DRIFT_PCT = 20;

export type Difference = {
  previous: number;
  amount: number;
  percent: number | null;
};

export type Comparison = {
  estimated: Difference | Pending;
  awarded: Difference | Pending;
  unitAmounts: number | Pending;
  warning: string | null;
};

const percentOf = (amount: number, base: number) =>
  (Math.sign(amount) *
    Number(halfUp(BigInt(Math.abs(amount)) * 1000n, BigInt(base)))) /
  10;

function difference(
  previous: number | Pending,
  budget: number | Pending,
): Difference | Pending {
  if (isPending(budget)) return budget;

  if (isPending(previous)) return previous;

  const amount = budget - previous;

  return {
    previous,
    amount,
    percent: previous === 0 ? null : percentOf(amount, previous),
  };
}

const spanishPercent = new Intl.NumberFormat("es-CL", {
  maximumFractionDigits: 1,
});

function driftWarning(code: string, awarded: Difference | Pending) {
  if (
    "pending" in awarded ||
    awarded.percent === null ||
    BigInt(Math.abs(awarded.amount)) * 100n <=
      BigInt(AWARD_DRIFT_PCT) * BigInt(awarded.previous)
  )
    return null;

  const shown = Math.abs(awarded.percent);
  const side =
    "% " +
    (awarded.percent > 0 ? "sobre" : "bajo") +
    " el monto adjudicado en " +
    code;

  if (shown === AWARD_DRIFT_PCT)
    return (
      "El Presupuesto referencial queda más del " +
      AWARD_DRIFT_PCT +
      side +
      ". Revisa cantidades y precios."
    );

  return (
    "El Presupuesto referencial queda " +
    spanishPercent.format(shown) +
    side +
    ", más del " +
    AWARD_DRIFT_PCT +
    "% de diferencia. Revisa cantidades y precios."
  );
}

export function compareWithPrevious(
  previous: PreviousTender,
  referenceBudget: number | Pending,
): Comparison {
  const awarded = difference(previous.awardedAmount, referenceBudget);

  return {
    estimated: difference(previous.estimatedAmount, referenceBudget),
    awarded,
    unitAmounts: previous.unitAmounts,
    warning: driftWarning(previous.code, awarded),
  };
}

export function priceFromSearch(
  description: Supply["description"],
  result: PriceSearchResult,
): WebPrice | Pending {
  switch (result.status) {
    case "found":
      return result.price;
    case "not-found":
      return procurement(
        "No se encontró un precio con fuente para " + description + ".",
      );
    case "failed":
      return procurement(
        "No se pudo buscar un precio para " +
          description +
          ". Ingresa el precio con su fuente.",
      );
  }
}
