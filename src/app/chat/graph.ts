import type { Graph, GraphNode, NodeKind } from "@/workspace/model";

// Pure rules of the knowledge view: what each kind is called, where each node
// sits, what a selection lights and which node lies under the pointer.

export type Point = [x: number, y: number, z: number];
export type Level = 0 | 1 | 2;

type KindRule = {
  one: string;
  many: string;
  // The first zoom level that shows the kind.
  level: Level;
  // Dot radius before perspective and zoom.
  size: number;
  // Distance from the parent in the layout.
  spread: number;
};

// In parent order: a node hangs from its closest neighbour of an earlier kind.
export const kindOrder: NodeKind[] = [
  "current",
  "previous",
  "document",
  "section",
  "passage",
];

export const kinds: Record<NodeKind, KindRule> = {
  current: { one: "Actual", many: "Actual", level: 0, size: 10, spread: 0 },
  previous: {
    one: "Licitación anterior",
    many: "Licitaciones anteriores",
    level: 0,
    size: 8,
    spread: 0.95,
  },
  document: {
    one: "Documento",
    many: "Documentos",
    level: 1,
    size: 6,
    spread: 0.7,
  },
  section: {
    one: "Sección",
    many: "Secciones",
    level: 2,
    size: 3.6,
    spread: 0.32,
  },
  passage: { one: "Cita", many: "Citas", level: 2, size: 1.94, spread: 0.13 },
};

export const levelOrder: Level[] = [0, 1, 2];
export const levels: Record<Level, { name: string; zoom: number }> = {
  0: { name: "Licitaciones", zoom: 1 },
  1: { name: "Documentos", zoom: 1.31 },
  2: { name: "Detalle", zoom: 3.45 },
};

export const levelAt = (zoom: number): Level =>
  zoom < 1.23 ? 0 : zoom < 2.65 ? 1 : 2;

export const shownAt = (kind: NodeKind, level: Level) =>
  kinds[kind].level <= level;

const rank = (kind: NodeKind) => kindOrder.indexOf(kind);

export type GraphIndex = {
  nodes: Map<string, GraphNode>;
  neighbors: Map<string, string[]>;
  parent: Map<string, string>;
  children: Map<string, string[]>;
};

function link(map: Map<string, string[]>, from: string, to: string) {
  const list = map.get(from);
  if (list) list.push(to);
  else map.set(from, [to]);
}

// The parent of each node is its neighbour of the latest earlier kind, so the
// direction of an edge does not matter.
function parentOf(node: GraphNode, index: GraphIndex) {
  const earlier = (index.neighbors.get(node.key) ?? []).flatMap((key) => {
    const other = index.nodes.get(key);
    return other && rank(other.kind) < rank(node.kind) ? [other] : [];
  });
  // On a tie the first edge wins.
  return earlier.reduce<GraphNode | undefined>(
    (best, other) =>
      !best || rank(other.kind) > rank(best.kind) ? other : best,
    undefined,
  )?.key;
}

export function indexGraph(graph: Graph): GraphIndex {
  const index: GraphIndex = {
    nodes: new Map(graph.nodes.map((node) => [node.key, node])),
    neighbors: new Map(),
    parent: new Map(),
    children: new Map(),
  };
  for (const [from, to] of graph.edges) {
    link(index.neighbors, from, to);
    link(index.neighbors, to, from);
  }
  for (const node of graph.nodes) {
    const parent = parentOf(node, index);
    if (parent === undefined) continue;
    index.parent.set(node.key, parent);
    link(index.children, parent, node.key);
  }
  return index;
}

// A repeatable number in [0, 1) for a key, so the picture does not depend on
// the order the nodes arrive in.
function random(key: string) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++)
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return ((Math.imul(hash >>> 0, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Point i of n spread evenly over a unit sphere.
function sphere(i: number, n: number): Point {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const turn = i * 2.399963;
  return [Math.cos(turn) * r, y, Math.sin(turn) * r];
}

const length = (p: Point) => Math.hypot(...p);
const scaled = (p: Point, by: number): Point => [
  p[0] * by,
  p[1] * by,
  p[2] * by,
];
const sum = (a: Point, b: Point): Point => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
const unit = (p: Point) => scaled(p, 1 / (length(p) || 1));

// Siblings spread around their parent and lean away from the centre, so each
// document keeps its sections and Citas in its own region.
function place(key: string, kind: NodeKind, at: Point, i: number, n: number) {
  const outward = length(at) ? scaled(unit(at), 0.9) : at;
  const direction = unit(sum(sphere(i, n), outward));
  return sum(
    at,
    scaled(direction, kinds[kind].spread * (0.75 + random(key) * 0.5)),
  );
}

// Same graph, same picture. Points fit in a sphere of radius 1.25.
export function layout(index: GraphIndex): Map<string, Point> {
  const points = new Map<string, Point>();
  const ordered = [...index.nodes.values()].sort(
    (a, b) => rank(a.kind) - rank(b.kind),
  );
  const roots = ordered.filter(({ key }) => !index.parent.has(key));
  roots.forEach(({ key, kind }, i) =>
    points.set(key, place(key, kind, [0, 0, 0], i, roots.length)),
  );
  for (const { key } of ordered) {
    const siblings = index.children.get(key) ?? [];
    const at = points.get(key) ?? [0, 0, 0];
    siblings.forEach((child, i) => {
      const kind = index.nodes.get(child)?.kind ?? "passage";
      points.set(child, place(child, kind, at, i, siblings.length));
    });
  }
  const widest = Math.max(1.25, ...[...points.values()].map(length));
  for (const [key, point] of points)
    points.set(key, scaled(point, 1.25 / widest));
  return points;
}

function ancestors(index: GraphIndex, key: string) {
  const chain: string[] = [];
  for (let at = index.parent.get(key); at; at = index.parent.get(at))
    chain.push(at);
  return chain;
}

function descendants(index: GraphIndex, key: string, into: Set<string>) {
  const queue = [key];
  for (let at = queue.pop(); at !== undefined; at = queue.pop())
    for (const child of index.children.get(at) ?? []) {
      into.add(child);
      queue.push(child);
    }
}

// What a selection lights: the node, its ancestors, its neighbours and all
// that hangs from it.
export function selectionPath(index: GraphIndex, key: string) {
  const path = new Set([key, ...ancestors(index, key)]);
  for (const other of index.neighbors.get(key) ?? []) path.add(other);
  descendants(index, key, path);
  return path;
}

// From the root down to the node.
export function trail(index: GraphIndex, key: string) {
  return [key, ...ancestors(index, key)]
    .reverse()
    .flatMap((at) => index.nodes.get(at) ?? []);
}

const amount = (count: number, one: string, many: string) =>
  `${count.toLocaleString("es-CL")} ${count === 1 ? one : many}`;

// The kinds the count line names, after the total.
const counted: [NodeKind, string, string][] = [
  ["document", "documento", "documentos"],
  ["previous", "Licitación anterior", "Licitaciones anteriores"],
  ["passage", "Cita", "Citas"],
];

export function countLine(graph: Graph) {
  const tally = new Map<NodeKind, number>();
  for (const { kind } of graph.nodes)
    tally.set(kind, (tally.get(kind) ?? 0) + 1);
  const parts = counted.flatMap(([kind, one, many]) => {
    const count = tally.get(kind) ?? 0;
    return count ? [amount(count, one, many)] : [];
  });
  return [amount(graph.nodes.length, "nodo", "nodos"), ...parts].join(" · ");
}

export type Camera = {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
};

// Pixels per layout unit at zoom 1.
export const scaleOf = (width: number, height: number) =>
  Math.min(width / (width < 500 ? 3.64 : 3.72), height / 2.27);

// Perspective projection of the demo's graph: rotate by yaw and pitch, divide
// by depth, then zoom and pan around a centre just above the middle.
export function project([x, y, z]: Point, camera: Camera) {
  const { yaw, pitch, zoom, width, height } = camera;
  const scale = scaleOf(width, height);
  const across = x * Math.cos(yaw) + z * Math.sin(yaw);
  const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
  const down = y * Math.cos(pitch) - depth * Math.sin(pitch);
  const factor = 3.6 / (3.6 - (depth * Math.cos(pitch) + y * Math.sin(pitch)));
  return {
    x: width * 0.5 + camera.panX + across * factor * scale * zoom,
    y: height * 0.48 + camera.panY + down * factor * scale * zoom,
    factor,
  };
}

export type Spot = { key: string; x: number; y: number; radius: number };

// The node whose edge is closest to the pointer, within the slack in pixels.
export function nearest(spots: Spot[], x: number, y: number, slack: number) {
  let best: string | null = null;
  let gap = slack;
  for (const spot of spots) {
    const away = Math.hypot(spot.x - x, spot.y - y) - spot.radius;
    if (away > gap) continue;
    gap = away;
    best = spot.key;
  }
  return best;
}
