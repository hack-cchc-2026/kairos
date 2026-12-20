import { describe, expect, it } from "vitest";
import { excerpt, fichaSections, type Row } from "../src/app/chat/ficha-view";
import { verifySources } from "../src/server/files";
import { pageKey, type Ficha } from "../src/shared/contracts";
import {
  citedData,
  previous,
  previousTenderDocuments,
} from "../src/tenders/demo-previous";
import { readPreviousTender } from "./previous-tender";

const ids = previousTenderDocuments.map((_, index) => "file-" + index);
const names = new Map(
  previousTenderDocuments.map((document, index) => [ids[index], document.name]),
);

const ficha: Ficha = {
  status: "draft",
  data: previous,
  sources: Object.fromEntries(
    citedData(ids).map(({ path, citation }) => [
      path,
      { ...citation, name: names.get(citation.attachmentId) ?? "" },
    ]),
  ),
  pages: {},
  confirmed: [],
};

const value = (text: string) => ({ kind: "value", text });

const row = (
  sections: ReturnType<typeof fichaSections>,
  title: string,
  label: string,
): Row | undefined =>
  sections
    .find((section) => section.title === title)
    ?.rows.find((entry) => entry.label === label);

describe("the Ficha view", () => {
  it("orders the sections as Mercado Público shows them, one per Partida", () => {
    expect(fichaSections(ficha).map((section) => section.title)).toEqual([
      "Datos generales",
      ...previous.items.map((_, index) => "Partida " + (index + 1)),
      "Presupuesto",
      "Licitación anterior",
      "Requerimiento",
    ]);
  });

  it("shows the presupuesto disponible as the person's amount or as a Finanzas Pendiente", () => {
    const shown = (
      available: number | { pending: { role: "finance"; reason: string } },
    ) =>
      row(
        fichaSections({
          ...ficha,
          data: { ...previous, budget: { available } },
        }),
        "Presupuesto",
        "Presupuesto disponible",
      );

    expect(shown(480000000)).toEqual({
      label: "Presupuesto disponible",
      paths: ["budget.available"],
      shown: { kind: "value", text: "$480.000.000" },
      sources: [],
    });
    expect(
      shown({ pending: { role: "finance", reason: "Sin respuesta." } })?.shown,
    ).toEqual({ kind: "pending", role: "finance", reason: "Sin respuesta." });
  });

  it("shows amounts, dates and durations as the source documents write them, next to their page", () => {
    const sections = fichaSections(ficha);

    expect(row(sections, "Licitación anterior", "Monto adjudicado")).toEqual({
      label: "Monto adjudicado",
      paths: ["previousTender.awardedAmount"],
      shown: {
        kind: "value",
        text:
          "$" + previous.previousTender.awardedAmount.toLocaleString("es-CL"),
      },
      sources: [ficha.sources["previousTender.awardedAmount"]],
    });
    expect(row(sections, "Licitación anterior", "Publicación")?.shown).toEqual({
      kind: "value",
      text: previous.previousTender.publishedOn.split("-").reverse().join("-"),
    });
    expect(
      row(sections, "Datos generales", "Duración del contrato")?.shown,
    ).toEqual({
      kind: "value",
      text: previous.general.contract.durationMonths + " meses",
    });
    expect(row(sections, "Datos generales", "Subcontratación")?.shown).toEqual({
      kind: "value",
      text: "No",
    });
    expect(row(sections, "Partida 3", "Cantidad")?.sources).toEqual([
      ficha.sources["items.2.quantity"],
    ]);
  });

  it("marks an amount the person confirmed and keeps the page it was quoted from", () => {
    const awarded = (data: Ficha["data"]) =>
      row(
        fichaSections({
          ...ficha,
          data,
          confirmed: ["previousTender.awardedAmount"],
        }),
        "Licitación anterior",
        "Monto adjudicado",
      );
    const toConfirm = {
      pending: { role: "procurement" as const, reason: "Confirma el monto." },
    };

    expect(awarded(previous)).toMatchObject({
      shown: { kind: "confirmed", text: "$234.892.700" },
      sources: [ficha.sources["previousTender.awardedAmount"]],
    });
    expect(
      awarded({
        ...previous,
        previousTender: {
          ...previous.previousTender,
          awardedAmount: toConfirm,
        },
      })?.shown,
    ).toEqual({
      kind: "pending",
      role: "procurement",
      reason: "Confirma el monto.",
    });
    expect(
      row(fichaSections(ficha), "Licitación anterior", "Monto adjudicado")
        ?.shown,
    ).toEqual({ kind: "value", text: "$234.892.700" });
  });

  it("shows every cited datum, each next to the page it was cited from", () => {
    const rows = fichaSections(ficha).flatMap((section) => section.rows);

    expect(new Set(rows.flatMap((entry) => entry.paths))).toEqual(
      new Set(Object.keys(ficha.sources)),
    );

    for (const entry of rows)
      expect(new Set(entry.sources.map(pageKey))).toEqual(
        new Set(entry.paths.map((path) => pageKey(ficha.sources[path]))),
      );
  });

  it("shows what the previous tender said about its criteria, schedule, annexes and bases", () => {
    const sections = fichaSections(ficha);
    const shown = (label: string) =>
      row(sections, "Licitación anterior", label)?.shown;
    const { criteria, annexes, bases } = previous.previousTender;

    expect(shown("Criterio 1")).toEqual(value(criteria[0].name));
    expect(shown("Ponderación del criterio 1")).toEqual(
      value(criteria[0].weight + "%"),
    );
    expect(shown("Adjudicación programada")).toEqual(value("23-10-2026"));
    expect(shown("Anexo 3")).toEqual(value(annexes[2].title));
    expect(shown("Cláusula técnica 2")).toEqual(
      value(bases.technical[1].title),
    );
    expect(shown("Texto de la cláusula administrativa 1")).toEqual(
      value(bases.administrative[0].text),
    );
  });

  it("joins a background tender into one row with each page it was cited from", () => {
    expect(
      row(fichaSections(ficha), "Licitación anterior", "Antecedente 1"),
    ).toEqual({
      label: "Antecedente 1",
      paths: [
        "previousTender.background.0.code",
        "previousTender.background.0.outcome",
        "previousTender.background.0.bidders",
      ],
      shown: { kind: "value", text: "2560-29-LP25 · adjudicada · 6 oferentes" },
      sources: [ficha.sources["previousTender.background.0.code"]],
    });
  });

  it("shows a Pendiente with its role and reason and without a source", () => {
    const pending = {
      ...ficha,
      data: {
        ...previous,
        items: previous.items.map((item) => ({
          ...item,
          quantity: {
            pending: {
              role: "requester" as const,
              reason: "Pregunta abierta.",
            },
          },
        })),
      },
      sources: {},
    };

    expect(row(fichaSections(pending), "Partida 1", "Cantidad")).toEqual({
      label: "Cantidad",
      paths: ["items.0.quantity"],
      shown: {
        kind: "pending",
        role: "requester",
        reason: "Pregunta abierta.",
      },
      sources: [],
    });
  });

  it("shows a Pendiente in every slot that the reconstruction may leave open", () => {
    const open = {
      pending: { role: "procurement" as const, reason: "Sin cita." },
    };
    const sections = fichaSections({
      ...ficha,
      data: {
        ...previous,
        general: { ...previous.general, name: open },
        items: previous.items.map((item) => ({
          ...item,
          description: open,
          unit: open,
        })),
        previousTender: { ...previous.previousTender, bidders: open },
        requirement: { objective: open, scope: open, exclusions: open },
      },
      sources: {},
    });
    const shown = { kind: "pending", role: "procurement", reason: "Sin cita." };

    for (const [title, label] of [
      ["Datos generales", "Nombre"],
      ["Partida 1", "Descripción"],
      ["Partida 1", "Unidad"],
      ["Licitación anterior", "Oferentes"],
      ["Requerimiento", "Objetivo"],
      ["Requerimiento", "Alcance"],
      ["Requerimiento", "Exclusiones"],
    ])
      expect(row(sections, title, label)?.shown, label).toEqual(shown);
  });

  it("keeps a part without data as an empty section", () => {
    const sections = fichaSections({
      ...ficha,
      data: { general: previous.general },
    });

    expect(
      sections.map((section) => [section.title, section.rows.length]),
    ).toEqual([
      ["Datos generales", expect.any(Number)],
      ["Partidas", 0],
      ["Presupuesto", 0],
      ["Licitación anterior", 0],
      ["Requerimiento", 0],
    ]);
  });
});

describe("the page of a source", () => {
  it("marks the cited quote inside the page text", () => {
    expect(
      excerpt(
        "Línea uno.\nMonto adjudicado: $1.\nFin.",
        "Monto adjudicado: $1.",
      ),
    ).toEqual({
      before: "Línea uno.\n",
      quote: "Monto adjudicado: $1.",
      after: "\nFin.",
    });
  });

  it("marks nothing when the quote is not on the page", () => {
    expect(excerpt("Línea uno.", "Otra línea.")).toBeNull();
  });

  it("marks a quote that the page breaks across lines in the page's own text", () => {
    expect(
      excerpt("Inicio.\nPlazo: 12\nmeses.\nFin.", "Plazo: 12 meses."),
    ).toEqual({
      before: "Inicio.\n",
      quote: "Plazo: 12\nmeses.",
      after: "\nFin.",
    });
  });

  it("marks exactly the quotes that pass verification", () => {
    const page = "Inicio.\nPlazo:  12\nmeses.\nFin.";
    const quotes = [
      "Plazo: 12 meses.",
      "Plazo: 12  meses.",
      "Plazo: 13 meses.",
      "Fin. Inicio.",
    ];

    for (const quote of quotes)
      expect(excerpt(page, quote) !== null).toBe(
        verifySources(
          [{ attachmentId: "file", page: 1, quote }],
          [{ id: "file", name: "bases.pdf", pages: [page] }],
        ).length === 1,
      );
  });

  it("opens every cited page of the previous tender's PDFs with its quote marked", async () => {
    const files = await readPreviousTender();

    for (const { citation } of citedData(files.map((file) => file.id))) {
      const page =
        files.find((file) => file.id === citation.attachmentId)?.pages[
          citation.page - 1
        ] ?? "";
      const marked = excerpt(page, citation.quote);

      expect(marked, citation.quote).not.toBeNull();
      expect([marked?.before, marked?.quote, marked?.after].join("")).toBe(
        page,
      );
    }
  });
});
