import { expect, it } from "vitest";
import {
  quantityChecks,
  quantityTotals,
  type QuantityRow,
} from "../src/tenders/quantities";

const source = { attachmentId: "a1", page: 4, quote: "Partida p4: tramos" };
const row = (index: number, unit: string, quantity: number | null) =>
  ({
    index,
    id: "p" + index,
    description: "Tramo " + index,
    unit,
    source,
    quantity,
  }) satisfies QuantityRow;

it("adds the rows of each unit apart and leaves an unread row out of the total", () => {
  const rows = [
    row(0, "m", 869.1),
    row(1, "m", 750.9),
    row(2, "m", 1611.9),
    row(3, "m", 892.3),
    row(4, "m²", 12826.8),
    row(5, "m", null),
  ];

  expect(quantityTotals(rows)).toEqual([
    { unit: "m", total: 4124.2, rows: 4, unread: 1 },
    { unit: "m²", total: 12826.8, rows: 1, unread: 0 },
  ]);
});

// C1: the narrative says about 4.110 m and the rows add up to 4.124,2 m.
const pages = [
  {
    id: "a1",
    name: "Bases.pdf",
    page: 2,
    text: "Objeto. El servicio contempla la limpieza de 4.110 m de cauces en total. Además 12.826,8 m² de rejillas.",
  },
];
const metres = [
  row(0, "m", 869.1),
  row(1, "m", 750.9),
  row(2, "m", 1611.9),
  row(3, "m", 892.3),
];

it("warns about the 14,2 m between the narrative total and the rows, citing it, without prorating", () => {
  const rows = structuredClone(metres);

  expect(quantityChecks(rows, pages)).toEqual([
    {
      unit: "m",
      stated: 4110,
      rows: 4124.2,
      difference: 14.2,
      source: {
        attachmentId: "a1",
        name: "Bases.pdf",
        page: 2,
        quote:
          "El servicio contempla la limpieza de 4.110 m de cauces en total",
      },
      question:
        "El texto indica 4.110 m y las Partidas suman 4.124,2 m: hay 14,2 m de diferencia. ¿Qué cantidad corresponde a cada Partida?",
    },
  ]);
  // No row is adjusted to absorb the difference.
  expect(rows).toEqual(metres);
});

it("raises nothing when the totals match, a row is unread or no total is stated", () => {
  const exact = [{ ...pages[0], text: "Total de 4.124,2 m de cauces." }];
  expect(quantityChecks(metres, exact)).toEqual([]);
  expect(quantityChecks([...metres, row(4, "m", null)], pages)).toEqual([]);
  expect(
    quantityChecks(metres, [{ ...pages[0], text: "Cauce de 4.110 m." }]),
  ).toEqual([]);
});
