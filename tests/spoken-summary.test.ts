import { expect, it } from "vitest";
import { spokenSummary } from "../src/server/spoken-summary";

const pointer = "Te dejé el detalle en el chat.";

const legal =
  "Según el artículo 22 del reglamento de la Ley N.º 19.886, la garantía de fiel cumplimiento corresponde al 5% del monto adjudicado, equivalente a $12.500.000, y no podrá constituirse con un instrumento distinto de los indicados en las bases.";

function longAnswer(ending: string, opening = "") {
  return [
    "## Decisiones pendientes",
    opening,
    "| Decisión | Monto | Plazo |",
    "| --- | --- | --- |",
    "| Garantía | $12.500.000 | 15 de marzo |",
    ...Array.from({ length: 25 }, () => `- **Garantía:** ${legal}`),
    "Fuente: https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=1234-56-LE25",
    ending,
  ].join("\n\n");
}

it.each([
  "Te recomiendo revisar la garantía antes de enviar.",
  "¡Hola! ¿En qué te ayudo hoy?",
  "Buenos días. Ya revisé tus documentos.",
])("speaks the short natural answer %j unchanged", (answer) => {
  expect(spokenSummary(answer)).toBe(answer);
});

it.each([
  [
    "**Ojo:** revisa la [garantía](https://bases.example/g) en `bases.pdf`.",
    "Ojo: revisa la garantía en bases.pdf.",
  ],
  [
    "Las bases están en https://www.mercadopublico.cl/ficha?id=1234.",
    "Las bases están en el enlace.",
  ],
  [
    "- Revisa la garantía\n- Firma el anexo 2",
    "Revisa la garantía. Firma el anexo 2.",
  ],
])("speaks %j without formatting or URLs", (answer, spoken) => {
  expect(spokenSummary(answer)).toBe(spoken);
});

it.each([
  ["a table", "| Monto | Plazo |\n| --- | --- |\n| $5.000 | lunes |"],
  ["a code block", '```json\n{ "monto": 5000 }\n```'],
  ["nothing", ""],
])("points to the chat for a reply holding only %s", (_, answer) => {
  expect(spokenSummary(answer)).toBe(pointer);
});

it("speaks the recommendation that closes a long answer on pending decisions", () => {
  const answer = longAnswer(
    "Mi recomendación es que avancemos primero con las decisiones técnicas.",
    "¡Hola! Revisé las bases de la licitación 1234-56-LE25 y tienes tres decisiones pendientes.",
  );

  expect(answer.length).toBeGreaterThan(5000);
  expect(spokenSummary(answer)).toBe(
    `Mi recomendación es que avancemos primero con las decisiones técnicas. ${pointer}`,
  );
});

it("prefers the closing recommendation over an earlier one and a trailing offer", () => {
  const closing =
    "Mi recomendación es que avancemos primero con las decisiones técnicas.";
  const answer = longAnswer(
    `${closing} ¿Quieres que prepare el anexo?`,
    "Te recomiendo leer las bases completas.",
  );

  expect(spokenSummary(answer)).toBe(`${closing} ${pointer}`);
});

it("keeps amounts, negations and abbreviations inside the chosen sentence", () => {
  const advice =
    "Te recomiendo no ofertar sobre 1.250,5 UF, según el art. 22 del reglamento.";

  expect(spokenSummary(longAnswer(advice))).toBe(`${advice} ${pointer}`);
});

it("asks the closing question of a long answer without a recommendation", () => {
  const question =
    "¿Confirmas que no superaremos los $12.500.000 del presupuesto?";

  expect(spokenSummary(longAnswer(question))).toBe(`${question} ${pointer}`);
});

it("never cuts a recommendation too long to speak and falls back to the opening fact", () => {
  const advice = `Te recomiendo ${"presentar la boleta de garantía por $12.500.000 y no por un monto menor, ".repeat(4)}antes del 15 de marzo.`;
  const spoken = spokenSummary(
    longAnswer(
      advice,
      "¡Hola! Tienes tres decisiones pendientes en la licitación 1234-56-LE25.",
    ),
  );

  expect(advice.length).toBeGreaterThan(280);
  expect(spoken).toBe(
    `Tienes tres decisiones pendientes en la licitación 1234-56-LE25. ${pointer}`,
  );
});

it("points to the chat when no sentence of a long answer fits", () => {
  const sentence = `La garantía ${"cubre el monto adjudicado de $12.500.000, ".repeat(8)}sin excepciones.`;
  const answer = Array.from({ length: 30 }, () => sentence).join(" ");

  expect(spokenSummary(answer)).toBe(pointer);
});
