import { describe, expect, it } from "vitest";
import { statedDates, statedNumbers } from "../src/tenders/stated";

describe("the numbers a quote states", () => {
  it("reads Chilean thousands and decimals", () => {
    expect(
      statedNumbers(
        "Monto adjudicado: $234.892.700 impuestos incluidos; 1.234,5 m2 y 0,5 km en 12 meses.",
      ),
    ).toEqual([234892700, 1234.5, 0.5, 12]);
  });

  it("ignores digits inside codes and units", () => {
    expect(statedNumbers("Partida p1 en m2: 85.000.")).toEqual([85000]);
  });

  it("reads each number with its sign", () => {
    expect(
      statedNumbers(
        "Monto adjudicado: -$234.892.700 impuestos incluidos; saldo $ -1.000 y - 12 meses.",
      ),
    ).toEqual([-234892700, -1000, -12]);
  });

  it("reads the dash inside a code as no sign", () => {
    expect(statedNumbers("Licitación 2345-96-LR26.")).toEqual([2345, 96]);
  });

  it("reads no part of a number it cannot read whole", () => {
    expect(statedNumbers("Ponderación: 12.5% y 12.34.567 m3.")).toEqual([]);
  });
});

describe("the dates a quote states", () => {
  it("reads Chilean day-first dates, ISO dates and dates in words", () => {
    expect(
      statedDates(
        "Publicada el 23-07-2026, cierre el 20/08/2026, apertura 2026-08-21 y adjudicación el 5 de octubre de 2026.",
      ),
    ).toEqual(["2026-07-23", "2026-08-20", "2026-08-21", "2026-10-05"]);
  });

  it("refuses a day that no calendar has", () => {
    expect(statedDates("Fecha: 31-13-2026.")).toEqual([]);
  });
});
