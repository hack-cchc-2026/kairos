import { describe, expect, it } from "vitest";
import { citedData } from "../src/tenders/demo-previous";
import { readStatements, withStatements } from "../src/tenders/demo-statements";
import { maxFacts } from "../src/tenders/history";
import { readPreviousTender } from "./previous-tender";

const page = (...lines: string[]) => ({
  id: "attachment",
  name: "otra licitación.pdf",
  pages: [lines.join("\n")],
});

describe("the demo reader of the synthetic previous tender", () => {
  it("reads every datum of the four PDFs back from the statement on its page", async () => {
    const files = await readPreviousTender();

    expect(readStatements(files)).toEqual(
      citedData(files.map((file) => file.id)),
    );
  });

  it("takes the value the page states, in Chilean formats", () => {
    const facts = readStatements([
      page(
        "Monto adjudicado: $1.234.567 impuestos incluidos.",
        "Fecha de adjudicación: 5 de marzo de",
        "2026.",
        "Cantidad de la Partida p2: 1.234,5.",
        "Resultado de la licitación antecedente 2: desierta.",
        "Subcontratación permitida: sí.",
        "Partida p2: «Roce de vegetación. Incluye taludes».",
      ),
    ]);

    expect(facts.map(({ path, value }) => [path, value])).toEqual([
      ["previousTender.awardedAmount", 1234567],
      ["previousTender.awardedOn", "2026-03-05"],
      ["items.1.quantity", 1234.5],
      ["previousTender.background.1.outcome", "deserted"],
      ["general.contract.subcontracting", true],
      ["items.1.description", "Roce de vegetación. Incluye taludes"],
    ]);
    expect(facts[1].citation).toEqual({
      attachmentId: "attachment",
      page: 1,
      quote: "Fecha de adjudicación: 5 de marzo de 2026.",
    });
  });

  it("skips a statement whose value its label cannot hold", () => {
    expect(
      readStatements([
        page(
          "Ofertas recibidas: seis oferentes.",
          "Plazo del contrato: 12 o 24 meses.",
          "Fecha de publicación: pronto.",
          "Subcontratación permitida: depende.",
          "Nombre de la licitación: sin comillas.",
          "Observación del revisor: «no es un dato de la Ficha».",
        ),
      ]),
    ).toEqual([]);
  });
});

describe("the facts reconstructTender checks in live mode", () => {
  it("adds each labelled statement of the attachments the model did not send", () => {
    const files = [
      page("Plazo del contrato: 12 meses.", "Subcontratación permitida: sí."),
    ];
    const sent = {
      path: "general.contract.durationMonths",
      value: 18,
      citation: { attachmentId: "attachment", page: 1, quote: "otra cita" },
    };

    expect(
      withStatements([sent], files).map(({ path, value }) => [path, value]),
    ).toEqual([
      ["general.contract.durationMonths", 18],
      ["general.contract.subcontracting", true],
    ]);
    expect(withStatements([], files)).toEqual(readStatements(files));
  });

  it("never sends more facts than reconstructTender takes", () => {
    const lines = Array.from(
      { length: maxFacts + 5 },
      (_, n) => "Cantidad de la Partida p" + (n + 1) + ": " + (n + 1) + ".",
    );

    expect(withStatements([], [page(...lines)])).toHaveLength(maxFacts);
  });
});
