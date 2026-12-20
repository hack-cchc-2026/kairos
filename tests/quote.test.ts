import { describe, expect, it } from "vitest";
import { findQuote } from "../src/shared/quote";

const page =
  "Cantidad de la Partida p1: 300 m3.\nMonto adjudicado: -$234.892.700 impuestos incluidos.\nSuperficie: 1.234,5 m2 en la Partida p15: 85.";

describe("finding a quote on its page", () => {
  it("finds a quote whose numbers are whole", () => {
    expect(findQuote(page, "Cantidad de la Partida p1: 300 m3.")).toEqual({
      start: 0,
      end: 34,
    });
    expect(
      findQuote(page, "Monto adjudicado: -$234.892.700 impuestos incluidos."),
    ).not.toBeNull();
  });

  it.each([
    ["the end of a number", "Cantidad de la Partida p1: 3"],
    ["the decimals of a number", "Superficie: 1.234"],
    ["the start of a number", "00 m3."],
    ["the sign of an amount", "$234.892.700 impuestos incluidos."],
    ["the digits of a code", "5: 85."],
  ])("refuses a quote that cuts %s", (_, quote) => {
    expect(findQuote(page, quote)).toBeNull();
  });

  it.each([
    [
      "a thousands dot",
      "Monto adjudicado: $234.892.700 impuestos incluidos.",
      "Monto adjudicado: $234.",
    ],
    [
      "a decimal comma",
      "Cantidad de la Partida p1: 1,5",
      "Cantidad de la Partida p1: 1,",
    ],
    [
      "a second thousands dot",
      "Monto adjudicado: $234.892.700 impuestos incluidos.",
      "Monto adjudicado: $234.892.",
    ],
    [
      "the digits after a thousands dot",
      "Monto adjudicado: $234.892.700 impuestos incluidos.",
      ".892.700 impuestos incluidos.",
    ],
    [
      "the digits after a decimal comma",
      "Cantidad de la Partida p1: 1,5 m3.",
      ",5 m3.",
    ],
    [
      "a date",
      "Fecha de publicación: 23-07-2026.",
      "Fecha de publicación: 23-07",
    ],
    [
      "a tender code",
      "Licitación pública ID: 2345-96-LR26.",
      "Licitación pública ID: 2345-96",
    ],
    ["a word", "Monto adjudicado: $1.000.", "onto adjudicado: $1.000."],
  ])(
    "refuses a quote that ends or starts inside %s of the page",
    (_, text, quote) => {
      expect(findQuote(text, quote)).toBeNull();
    },
  );

  it("finds a later passage that holds the quote whole", () => {
    const text = "Cantidad: 300 m3. Cantidad: 3 m3.";

    expect(findQuote(text, "Cantidad: 3")).toEqual({ start: 18, end: 29 });
  });

  it("accepts a quote that ends with the sentence after a whole number", () => {
    expect(
      findQuote(
        "Monto adjudicado: $234.892.700.\nFin.",
        "Monto adjudicado: $234.892.700.",
      ),
    ).toEqual({ start: 0, end: 31 });
  });
});
