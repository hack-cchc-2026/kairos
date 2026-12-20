import { labor } from "./reference-fixture";
export const item = {
  id: "retiro",
  description: "Retiro de residuos",
  unit: "m³",
  quantity: 10,
};
const truck = {
  family: "camión",
  specification: "tolva",
  unit: "jornada",
  scope: "retiro",
  conditions: "día",
};
export const removalPlan = {
  process: "123-1-LR25",
  authorized: [{ file: "A.txt", bidder: "A" }],
  supplies: [
    {
      id: "ayudante",
      ...labor,
      use: { itemId: item.id, kind: "labor", rate: 0.1 },
    },
    { id: "camion", ...truck, use: { itemId: item.id, kind: "equipment" } },
  ],
  recipes: [
    {
      id: item.id,
      description: item.description,
      unit: item.unit,
      overheadPct: 10,
      profitPct: 5,
    },
  ],
};
export function removalFiles(description = item.description, price = true) {
  const usage = { description, unit: item.unit, consumed: 1, output: 10 };
  const quotes = [
    { ...truck, usage, amount: 120000 },
    ...(price ? [{ ...labor, amount: 48000 }] : []),
  ];
  return [
    { id: "manifest", name: "apu.txt", pages: [JSON.stringify(removalPlan)] },
    {
      id: "a",
      name: "A.txt",
      pages: [
        JSON.stringify({
          process: removalPlan.process,
          bidder: "A",
          date: "2026-05-05",
          quotes,
        }),
      ],
    },
  ];
}
