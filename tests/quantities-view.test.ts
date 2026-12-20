import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Quantities } from "../src/app/chat/quantities";
import type { QuantityCheck, QuantityRow } from "../src/tenders/quantities";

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
const render = (rows: QuantityRow[], checks: QuantityCheck[] = []) =>
  renderToStaticMarkup(
    createElement(Quantities, {
      id: "c1",
      rows,
      checks,
      refresh: async () => {},
    }),
  );

it("renders nothing without scanned rows", () => {
  expect(render([])).toBe("");
});

it("shows each row with its page, keeps an unread one empty and totals per unit", () => {
  const markup = render([row(0, "m", 750.9), row(1, "m²", null)]);

  expect(markup).toContain("Tramo 0 (m) · pág. 4");
  expect(markup).toContain('value="750.9"');
  expect(markup).toMatch(
    /id="quantity-1"[^>]*placeholder="Ilegible"[^>]*value=""/,
  );
  expect(markup).toContain("Suma de Partidas en m: 750,9");
  expect(markup).toContain("Suma de Partidas en m²: 0 · 1 sin leer");
  // Unchanged or empty values cannot be saved.
  expect(
    markup.match(/<button[^>]*disabled=""[^>]*>Guardar cantidad/g),
  ).toHaveLength(2);
});

it("warns about a stated total that differs from the rows with its source and question", () => {
  const markup = render(
    [row(0, "m", 4124.2)],
    [
      {
        unit: "m",
        stated: 4110,
        rows: 4124.2,
        difference: 14.2,
        source: {
          attachmentId: "a1",
          name: "Bases.pdf",
          page: 2,
          quote: "Limpieza de 4.110 m de cauces en total",
        },
        question: "¿Qué cantidad corresponde a cada Partida?",
      },
    ],
  );

  expect(markup).toContain('role="alert"');
  expect(markup).toContain("El total del texto no coincide en m");
  expect(markup).toContain("Bases.pdf, pág. 2");
  expect(markup).toContain("«Limpieza de 4.110 m de cauces en total»");
  expect(markup).toContain(
    "Aclaración al mandante: ¿Qué cantidad corresponde a cada Partida?",
  );
  expect(markup).toContain("No se reparte entre las Partidas.");
});
