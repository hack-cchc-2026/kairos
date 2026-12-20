// APU pricing shared by KAI and Bob. Decimal arithmetic is exact, so a price
// does not depend on binary rounding of yields or percentages.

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

const times = (a: Decimal, b: Decimal): Decimal => ({
  units: a.units * b.units,
  scale: a.scale * b.scale,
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

// Every amount here is non-negative, so half up is (2n + d) / 2d.
const pesos = ({ units, scale }: Decimal) =>
  Number((2n * units + scale) / (2n * scale));

export type PricedApu = {
  supplies: {
    yield: number;
    price: { amount: number } | { pending: unknown };
  }[];
  overheadPct: number;
  profitPct: number;
};

// The sum of yield times price of the supplies, times (100 + gastos generales
// + utilidad) / 100, in whole pesos. Null while a supply has no price.
export function apuUnitPrice(apu: PricedApu): number | null {
  const direct: Decimal[] = [];

  for (const supply of apu.supplies) {
    if (!("amount" in supply.price)) return null;
    direct.push(times(decimal(supply.yield), decimal(supply.price.amount)));
  }

  const markup = sum([100, apu.overheadPct, apu.profitPct].map(decimal));

  return pesos(
    times(sum(direct), { units: markup.units, scale: markup.scale * 100n }),
  );
}

// A Partida's total: its unit price times its published quantity, in whole pesos.
export const lineTotal = (unitPrice: number, quantity: number) =>
  pesos(times(decimal(unitPrice), decimal(quantity)));
