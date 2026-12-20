import { describe, expect, it } from "vitest";
import { kai } from "../src/profile/kai";
import { extractPages } from "../src/server/files";
import { findQuote } from "../src/shared/quote";
import {
  citedData,
  pageText,
  previousTenderDocuments,
} from "../src/tenders/demo-previous";
import {
  readStatements,
  statement,
  withStatements,
} from "../src/tenders/demo-statements";
import { fact, maxFacts, reconstruct } from "../src/tenders/history";
import { pdf } from "./pdf.mjs";
import { readPreviousTender } from "./previous-tender";

const page = (...lines: string[]) => ({
  id: "attachment",
  name: "otra licitación.pdf",
  pages: [lines.join("\n")],
});

const withDescription = (value: string) =>
  Promise.all(
    previousTenderDocuments.map(async ({ name, pages }, index) => {
      const bytes = pdf(
        pages.map((lines) =>
          pageText(
            lines.map((line) =>
              line.datum?.path === "general.description"
                ? { text: statement(line.datum.path, value) }
                : line,
            ),
          ),
        ),
      );

      return {
        id: "attachment-" + (index + 1),
        name,
        pages: await extractPages(new File([bytes], name), kai.limits),
      };
    }),
  );

const description =
  "Servicio de mantención preventiva y correctiva de quebradas, cauces y canales de aguas lluvia de la comuna, que comprende el roce manual y mecanizado de vegetación, el retiro de ramas, basuras y escombros, el transporte de los residuos a un sitio de disposición final autorizado, la limpieza de cámaras, sumideros y rejillas, y el registro fotográfico antes y después de la faena. El contratista dispone de cuadrillas, maquinaria, herramientas y elementos de protección, coordina cada intervención con la Unidad Técnica y entrega un informe mensual con las cantidades por partida y por sector.";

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

  it("cites a long labelled text by the longest excerpt of its page within the citation limit", async () => {
    const files = await withDescription(description);
    const said = statement("general.description", description);
    const stated = readStatements(files);
    const quote = said.slice(0, said.lastIndexOf(" ", 500));

    expect(said).toHaveLength(622);
    expect(stated).toHaveLength(citedData(files.map((file) => file.id)).length);
    expect(
      stated.find((entry) => entry.path === "general.description"),
    ).toEqual({
      path: "general.description",
      value: description,
      citation: { attachmentId: "attachment-2", page: 1, quote },
    });
    expect(findQuote(files[1].pages[0], quote)).not.toBeNull();
  });

  it("ends the excerpt before a word whose cut the page would not verify", () => {
    const terms =
      "Pago mensual contra estado de avance aprobado por la Unidad Técnica, "
        .repeat(9)
        .slice(0, 482);
    const said = statement(
      "general.contract.paymentTerms",
      terms + " $ 25.000 por cada visita adicional",
    );

    expect(said.slice(0, 500)).toBe("Forma de pago: «" + terms + " $");
    expect(readStatements([page(said)])[0]?.citation.quote).toBe(
      "Forma de pago: «" + terms,
    );
  });

  it("drops each statement it cannot turn into a fact and keeps the rest", () => {
    const facts = readStatements([
      page(
        "Rubro 501: «Servicios de aseo».",
        "Partida p0: «Roce de vegetación».",
        "Cantidad de la Partida p1: " + "9".repeat(400) + ".",
        "Plazo del contrato: 24 meses desde el acta de inicio" +
          ", prorrogables por acuerdo de las partes".repeat(14) +
          ".",
        "Descripción del servicio: «" + "A".repeat(600) + "».",
        "Subcontratación permitida: no.",
      ),
    ]);

    expect(facts.map(({ path, value }) => [path, value])).toEqual([
      ["general.contract.subcontracting", false],
    ]);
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

  it("rebuilds the Ficha from a long labelled description with its full text and page", async () => {
    const files = await withDescription(description);
    const facts = fact.array().max(maxFacts).parse(withStatements([], files));
    const described = facts.find(
      (entry) => entry.path === "general.description",
    );
    const result = reconstruct(
      { need: { previousTender: "2345-96-LR26", changes: [] }, facts },
      files,
    );

    expect(result.unverified).not.toContain("general.description");
    expect(result.writes).toContainEqual({
      part: "general",
      value: expect.objectContaining({ description }),
    });
    expect(result.writes).toContainEqual({
      part: "sources",
      value: expect.objectContaining({
        "general.description": described?.citation,
      }),
    });
  });
});
