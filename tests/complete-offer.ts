import { lineTotal } from "../src/tenders/apu";
import type { PublicTender } from "../src/tenders/schema";
import type { OfferWrite } from "../src/offers/schema";

// The structure of an APU of one Insumo, as technical-analyst writes it.
export const structureOf = () => ({
  supplies: [
    {
      id: "s1",
      kind: "material" as const,
      description: "Insumo de prueba",
      unit: "un",
      yield: 1,
    },
  ],
});

// The price of that Insumo, without GG or utilidad, so its unit price is
// `amount`, confirmed by the person.
export const priced = (amount: number) => ({
  unitPrice: amount,
  prices: {
    s1: {
      kind: "material" as const,
      unit: "un",
      amount,
      source: { kind: "user" as const, correctedOn: "2026-12-19" },
    },
  },
  overheadPct: 0,
  profitPct: 0,
});

// The structure of every published Partida.
export const structures = (tender: PublicTender) =>
  Object.fromEntries(tender.items.map((item) => [item.id, structureOf()]));

export const totalAt = (tender: PublicTender, unitPrice: number) =>
  tender.items.reduce(
    (sum, item) =>
      sum +
      (typeof item.quantity === "number"
        ? lineTotal(unitPrice, item.quantity)
        : 0),
    0,
  );

// Every part an Oferta needs to be sent, each Partida at `unitPrice`.
export function completeOffer(
  tender: PublicTender,
  unitPrice: number,
): OfferWrite[] {
  return [
    {
      part: "annexes",
      value: {
        "anexo-1": {
          "razon-social": "Constructora de ejemplo SpA",
          rut: "76.000.000-0",
          representante: "Representante de ejemplo",
        },
        "anexo-2": {
          obras: [
            {
              mandante: "Municipalidad de ejemplo",
              obra: "Limpieza de cauces",
              termino: "2025-11-30",
            },
          ],
          maquinaria: [
            { equipo: "Retroexcavadora", cantidad: 2, propia: true },
          ],
        },
        "anexo-3": {
          "plazo-dias": 10,
          "acepta-bases": true,
        },
      },
    },
    {
      part: "technical",
      value: Object.fromEntries(
        tender.technicalOffer.map((section) => [
          section.id,
          "Texto de ejemplo para " + section.title + ".",
        ]),
      ),
    },
    { part: "apu", value: structures(tender) },
    {
      part: "economic",
      value: Object.fromEntries(
        tender.items.map((item) => [item.id, priced(unitPrice)]),
      ),
    },
  ];
}
