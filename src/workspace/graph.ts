import { excerpt, sourceKey, type Outline } from "./common";
import type { Graph, GraphNode, Passage, Place, Section } from "./model";

type Head = { title: string; label: string; detail: string };

const sectionKey = (document: string, section: string) =>
  `section:${document}:${section}`;

// Where a passage reads in full: its attachment page, when the workspace has it.
function placeOf({ source }: Passage, pages: Set<string>): Place | undefined {
  const document = "attachment:" + source.attachmentId;
  const section = "page-" + source.page;

  return pages.has(sectionKey(document, section))
    ? { document, section }
    : undefined;
}

function sectionGraph(
  document: string,
  parent: string,
  section: Section,
  pages: Set<string>,
): Graph {
  const key = sectionKey(document, section.id);
  const passages = section.passages.map((passage) => ({
    passage,
    cited: "passage:" + sourceKey(passage.source),
  }));

  return {
    nodes: [
      {
        key,
        kind: "section",
        label: section.title,
        title: section.title,
        detail: excerpt(section.body),
        place: { document, section: section.id },
      },
      ...passages.map(({ passage, cited }): GraphNode => ({
        key: cited,
        kind: "passage",
        label: passage.label,
        title: passage.label,
        detail: passage.source.quote,
        place: placeOf(passage, pages),
        source: passage.source,
      })),
    ],
    edges: [
      [parent, key],
      ...passages.map(({ cited }): [string, string] => [key, cited]),
    ],
  };
}

// The Licitación anterior is a document of its own kind.
function documentGraph(
  { document, sections }: Outline,
  pages: Set<string>,
): Graph {
  const previous = document.id === "previous";
  const key = previous ? "previous" : "doc:" + document.id;
  const parts = sections.map((section) =>
    sectionGraph(document.id, key, section, pages),
  );

  return {
    nodes: [
      {
        key,
        kind: previous ? "previous" : "document",
        label: document.title,
        title: document.title,
        detail: document.meta,
        place: { document: document.id },
      },
      ...parts.flatMap((part) => part.nodes),
    ],
    edges: [["tender", key], ...parts.flatMap((part) => part.edges)],
  };
}

// The Licitación, each document, each section and each cited passage, linked
// only where the stored data links them, plus the agent's own stored links.
// Keys come from stored ids, so a second read of the same data gives the same
// graph. A node or edge reached twice appears once.
export function graphOf(head: Head, outlines: Outline[], links: Graph): Graph {
  const pages = new Set(
    outlines.flatMap(({ document, sections }) =>
      sections.map((section) => sectionKey(document.id, section.id)),
    ),
  );
  const parts: Graph[] = [
    { nodes: [{ key: "tender", kind: "current", ...head }], edges: [] },
    ...outlines.map((outline) => documentGraph(outline, pages)),
    links,
  ];
  const nodes = parts.flatMap((part) => part.nodes);
  const edges = parts.flatMap((part) => part.edges);

  return {
    nodes: [...new Map(nodes.map((node) => [node.key, node])).values()],
    edges: [...new Map(edges.map((edge) => [edge.join("\n"), edge])).values()],
  };
}
