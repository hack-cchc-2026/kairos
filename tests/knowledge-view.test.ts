import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Inspector, KnowledgeView, NodeList } from "../src/app/chat/knowledge";
import { indexGraph } from "../src/app/chat/graph";
import type { Graph } from "../src/workspace/model";

const graph: Graph = {
  nodes: [
    {
      key: "tender",
      kind: "current",
      label: "Aseo",
      title: "Servicio de aseo",
      detail: "Licitación en preparación.",
      place: { document: "ficha" },
    },
    {
      key: "previous",
      kind: "previous",
      label: "2023",
      title: "Licitación anterior",
      detail: "",
    },
    {
      key: "bases",
      kind: "document",
      label: "Bases",
      title: "Bases técnicas",
      detail: "",
    },
    {
      key: "training",
      kind: "section",
      label: "Capacitación",
      title: "Capacitación",
      detail: "",
    },
    {
      key: "cita",
      kind: "passage",
      label: "TDR p4",
      title: "Taller de dos horas",
      detail: "Un taller remoto de dos horas.",
      source: {
        attachmentId: "a1",
        page: 4,
        quote: "Un taller remoto de dos horas.",
        name: "TDR.pdf",
      },
    },
  ],
  edges: [
    ["tender", "previous"],
    ["tender", "bases"],
    ["bases", "training"],
    ["training", "cita"],
  ],
};
const index = indexGraph(graph);
const noop = () => {};
const view = (value: Graph) =>
  renderToStaticMarkup(
    createElement(KnowledgeView, { graph: value, onOpen: noop }),
  );
const inspect = (key: string, onOpen: (() => void) | null = noop) => {
  const node = index.nodes.get(key);
  if (!node) throw new Error("No node " + key);
  return renderToStaticMarkup(
    createElement(Inspector, { node, index, choose: noop, onOpen }),
  );
};

describe("the knowledge view", () => {
  it("counts the graph under its heading", () => {
    const markup = view(graph);
    expect(markup).toContain("Grafo de conocimiento");
    expect(markup).toContain(
      "5 nodos · 1 documento · 1 Licitación anterior · 1 Cita",
    );
  });

  it("offers the canvas tools by name", () => {
    const markup = view(graph);
    for (const name of ["Alejar", "Acercar", "Restablecer mapa"])
      expect(markup).toContain(`aria-label="${name}"`);
    expect(markup).toMatch(/<canvas[^>]*tabindex="0"[^>]*aria-label="Grafo/);
  });

  it("starts on the Licitaciones level", () => {
    expect(view(graph)).toMatch(/aria-pressed="true"[^>]*>Licitaciones</);
  });

  it("names each kind in the legend", () => {
    const markup = view(graph);
    for (const name of [
      "Actual",
      "Licitaciones anteriores",
      "Documentos",
      "Secciones",
      "Citas",
    ])
      expect(markup).toContain(`</i>${name}</span>`);
  });

  it("inspects the current node first and opens its place", () => {
    const markup = view(graph);
    expect(markup).toContain("Servicio de aseo");
    expect(markup).toContain("Ver en el documento");
  });

  it("says so when the graph is empty", () => {
    expect(view({ nodes: [], edges: [] })).toContain(
      "Todavía no hay nodos en el grafo.",
    );
  });
});

describe("the inspector", () => {
  it("shows a Cita through the quote dialog trigger", () => {
    expect(inspect("cita")).toContain("TDR.pdf · pág. 4");
  });

  it("leads back to the parent node", () => {
    expect(inspect("cita")).toMatch(/<button[^>]*>.*Capacitación<\/button>/);
  });

  it("offers no place for a node without one", () => {
    expect(inspect("cita")).not.toContain("Ver en el documento");
  });

  it("disables the place while a lock holds the tab", () => {
    const place =
      /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Ver en el documento/;

    expect(inspect("tender", null)).toMatch(place);
    expect(inspect("tender")).not.toMatch(place);
  });
});

describe("the list", () => {
  const markup = renderToStaticMarkup(
    createElement(NodeList, { graph, index, selected: "tender", choose: noop }),
  );

  it("lists every node as a button", () => {
    expect(markup.match(/<button/g)).toHaveLength(graph.nodes.length);
  });

  it("names a nested node with its parent", () => {
    expect(markup).toContain("Capacitación · Taller de dos horas");
  });

  it("marks the selected node", () => {
    expect(markup).toMatch(/aria-current="true"[^>]*>.*Servicio de aseo/);
  });
});
