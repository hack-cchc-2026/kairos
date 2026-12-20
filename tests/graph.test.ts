import { describe, expect, it } from "vitest";
import {
  countLine,
  indexGraph,
  layout,
  levelAt,
  nearest,
  project,
  selectionPath,
  shownAt,
  trail,
  type Point,
} from "../src/app/chat/graph";
import type { Graph, GraphNode, NodeKind } from "../src/workspace/model";

const node = (key: string, kind: NodeKind): GraphNode => ({
  key,
  kind,
  label: key,
  title: key,
  detail: "",
});

// The shape the workspace derives: the Licitación, its documents, their
// sections and the passages each section cites.
function tree(documents: number, sections: number, passages: number): Graph {
  const nodes = [node("tender", "current"), node("previous", "previous")];
  const edges: [string, string][] = [["tender", "previous"]];
  for (let d = 0; d < documents; d++) {
    const doc = `doc${d}`;
    nodes.push(node(doc, "document"));
    edges.push(["tender", doc]);
    for (let s = 0; s < sections; s++) {
      const section = `${doc}/s${s}`;
      nodes.push(node(section, "section"));
      edges.push([doc, section]);
      for (let p = 0; p < passages; p++) {
        const passage = `${section}/p${p}`;
        nodes.push(node(passage, "passage"));
        edges.push([section, passage]);
      }
    }
  }
  return { nodes, edges };
}

const small = tree(1, 1, 2);
const large = tree(9, 10, 16);
const distance = (a: Point, b: Point) =>
  Math.hypot(...a.map((v, i) => v - b[i]));
const pointOf = (points: Map<string, Point>, key: string) => {
  const point = points.get(key);
  if (!point) throw new Error("No point for " + key);
  return point;
};

describe("layout", () => {
  it("draws the same picture for the same graph", () => {
    expect(layout(indexGraph(large))).toEqual(layout(indexGraph(large)));
  });

  it("places every node of a large graph inside the view", () => {
    const points = layout(indexGraph(large));
    expect(points.size).toBe(large.nodes.length);
    for (const point of points.values())
      expect(Math.hypot(...point)).toBeLessThanOrEqual(1.3);
  });

  it("places every node of a small graph inside the view", () => {
    const points = [...layout(indexGraph(small)).values()];
    expect(points.every((p) => p.every(Number.isFinite))).toBe(true);
    expect(points.every((p) => Math.hypot(...p) <= 1.3)).toBe(true);
  });

  it("keeps a passage closer to its section than to the Licitación", () => {
    const points = layout(indexGraph(large));
    const passage = pointOf(points, "doc3/s4/p5");
    expect(distance(passage, pointOf(points, "doc3/s4"))).toBeLessThan(
      distance(passage, pointOf(points, "tender")),
    );
  });
});

describe("levels", () => {
  it("shows the Licitaciones first, then documents, then the detail", () => {
    expect(shownAt("previous", 0)).toBe(true);
    expect(shownAt("document", 0)).toBe(false);
    expect(shownAt("document", 1)).toBe(true);
    expect(shownAt("passage", 1)).toBe(false);
    expect(shownAt("passage", 2)).toBe(true);
  });

  it("reads the level from the zoom", () => {
    expect([0.72, 1, 1.31, 3.45, 7].map(levelAt)).toEqual([0, 0, 1, 2, 2]);
  });
});

describe("selection", () => {
  const index = indexGraph(large);

  it("lights a passage with its ancestors and not a sibling document", () => {
    const path = selectionPath(index, "doc3/s4/p5");
    expect(
      ["tender", "doc3", "doc3/s4", "doc3/s4/p5"].every((key) => path.has(key)),
    ).toBe(true);
    expect(path.has("doc2")).toBe(false);
  });

  it("lights every node of a document when the document is chosen", () => {
    const path = selectionPath(index, "doc3");
    expect(path.has("doc3/s9/p15")).toBe(true);
    expect(path.has("doc4/s0")).toBe(false);
  });

  it("lights everything when the Licitación is chosen", () => {
    expect(selectionPath(index, "tender").size).toBe(large.nodes.length);
  });

  it("walks from the Licitación down to the chosen node", () => {
    expect(trail(index, "doc3/s4/p5").map(({ key }) => key)).toEqual([
      "tender",
      "doc3",
      "doc3/s4",
      "doc3/s4/p5",
    ]);
  });

  it("hangs a node under its closest kind whatever the edge direction", () => {
    const graph: Graph = {
      nodes: [
        node("tender", "current"),
        node("doc", "document"),
        node("cita", "passage"),
      ],
      edges: [
        ["cita", "tender"],
        ["doc", "tender"],
        ["cita", "doc"],
      ],
    };
    expect(trail(indexGraph(graph), "cita").map(({ key }) => key)).toEqual([
      "tender",
      "doc",
      "cita",
    ]);
  });
});

describe("projection and hit-testing", () => {
  const camera = {
    yaw: 0,
    pitch: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    width: 800,
    height: 450,
  };

  it("projects the centre of the cloud to the centre of the canvas", () => {
    expect(project([0, 0, 0], camera)).toEqual({ x: 400, y: 216, factor: 1 });
  });

  it("turns a node on the right to the left after half a turn", () => {
    expect(project([1, 0, 0], camera).x).toBeGreaterThan(400);
    expect(project([1, 0, 0], { ...camera, yaw: Math.PI }).x).toBeLessThan(400);
  });

  const spots = [
    { key: "a", x: 100, y: 100, radius: 4 },
    { key: "b", x: 112, y: 100, radius: 4 },
  ];

  it("picks the closest node under the pointer", () => {
    expect(nearest(spots, 104, 100, 6)).toBe("a");
    expect(nearest(spots, 109, 100, 6)).toBe("b");
  });

  it("picks nothing beyond the slack", () => {
    expect(nearest(spots, 100, 140, 6)).toBeNull();
  });
});

describe("countLine", () => {
  it("counts the nodes and names what they are", () => {
    expect(countLine(large)).toBe(
      "1.541 nodos · 9 documentos · 1 Licitación anterior · 1.440 Citas",
    );
  });

  it("leaves out the kinds the graph lacks", () => {
    expect(countLine({ nodes: [node("tender", "current")], edges: [] })).toBe(
      "1 nodo",
    );
  });
});
