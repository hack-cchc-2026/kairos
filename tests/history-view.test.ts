import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HistoryView } from "../src/app/chat/history";
import type { Entry, Stage, WorkspaceDocument } from "../src/workspace/model";

const stages: Stage[] = [
  {
    id: "bases",
    name: "Revisar bases",
    short: "Bases",
    status: "done",
    steps: [],
  },
  {
    id: "technical",
    name: "Bases técnicas",
    short: "Técnicas",
    status: "current",
    steps: [],
  },
];
const documents: WorkspaceDocument[] = [
  {
    id: "draft",
    title: "Bases técnicas",
    folder: "Licitación",
    icon: "draft",
    meta: "",
    stage: "technical",
    source: false,
    view: { kind: "draft" },
  },
];
const change: Entry = {
  id: "e1",
  at: "2026-12-19T12:04:00Z",
  who: "Tú",
  stage: "technical",
  action: "Aprobaste el cambio de KAI",
  detail: "Capacitación de usuarios",
  version: 2,
  passages: [
    {
      label: "TDR",
      source: {
        attachmentId: "a1",
        page: 4,
        quote: "Un taller remoto de dos horas.",
        name: "TDR.pdf",
      },
    },
  ],
  places: [{ document: "draft" }],
  change: { before: "una hora", after: "dos horas" },
};
const undated: Entry = {
  id: "e2",
  at: null,
  who: "KAI",
  stage: null,
  action: "Revisó la Ficha",
  detail: "",
  passages: [],
  places: [],
};

function html(
  entries: Entry[],
  subject: "Licitación" | "Oferta" = "Licitación",
  onOpen: (() => void) | null = () => {},
) {
  return renderToStaticMarkup(
    createElement(HistoryView, {
      entries,
      stages,
      documents,
      subject,
      onOpen,
    }),
  );
}

describe("the history view", () => {
  it("names the Actividad after its subject", () => {
    expect(html([], "Oferta")).toContain("Actividad de la Oferta");
  });

  it("counts the entries on screen", () => {
    expect(html([change, undated])).toContain("2 registros");
  });

  it("offers Todos and one filter per step of the plan, Todos pressed", () => {
    const markup = html([change]);
    // «Etapa» names the preparation of an area of the Oferta (ADR 0033).
    expect(markup).toContain('aria-label="Filtrar por paso del plan"');
    expect(markup).toMatch(/title="Todos los pasos"[^>]*>Todos</);
    expect(markup).not.toMatch(/etapa/i);
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Todos</);
    expect(markup).toMatch(/title="Bases técnicas"[^>]*>Técnicas</);
  });

  it("shows who, the stage with its version and the hour", () => {
    const markup = html([change]);
    expect(markup).toContain("<strong>Tú</strong>");
    expect(markup).toContain("Bases técnicas · v2");
    expect(markup).toContain('dateTime="2026-12-19T12:04:00Z"');
  });

  it("shows no time for an entry without a date", () => {
    expect(html([undated])).not.toContain("<time");
  });

  it("opens the Cita in the quote dialog trigger", () => {
    expect(html([change])).toContain("TDR.pdf · pág. 4");
  });

  it("names each place with its document", () => {
    expect(html([change])).toMatch(/<button[^>]*>.*Bases técnicas<\/span>/);
  });

  it("disables each place while a lock holds the tab", () => {
    const place =
      /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Bases técnicas/;

    expect(html([change], "Licitación", null)).toMatch(place);
    expect(html([change])).not.toMatch(place);
  });

  it("offers the changes only when the entry has them", () => {
    expect(html([change])).toContain("Ver cambios");
    expect(html([undated])).not.toContain("Ver cambios");
  });

  it("says so when there is nothing to show", () => {
    expect(html([])).toContain("Todavía no hay registros en la actividad.");
  });
});
