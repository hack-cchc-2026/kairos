import type { GraphNode, NodeKind } from "@/workspace/model";
import { kinds, project, scaleOf, type Camera, type Point } from "./graph";

// Painting of the knowledge canvas, ported from the demo's renderer: a glow
// behind each lit Licitación and document, the edges, the sections and Citas
// back to front, then ringed dots for the Licitaciones, the documents, the
// selection and the hovered node.

export type Body = {
  node: GraphNode;
  parent: string | undefined;
  point: Point;
  // A Licitación or a document: drawn ringed and labelled before the detail.
  major: boolean;
  x: number;
  y: number;
  // Offset from the centre of the canvas before zoom and pan.
  u: number;
  v: number;
  factor: number;
  radius: number;
  visible: boolean;
  on: boolean;
};

export type Tones = Record<NodeKind, string> & {
  background: string;
  dark: boolean;
};

export type Scene = {
  bodies: Body[];
  edges: [Body, Body][];
  camera: Camera;
  ratio: number;
  root: Body | undefined;
  selected: Body | undefined;
  hover: Body | null;
  tones: Tones;
};

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

// The canvas reads its colours from the view's stylesheet on every frame, so
// a theme switch repaints in the new tones.
export function readTones(canvas: HTMLCanvasElement): Tones {
  const style = getComputedStyle(canvas);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    current: read("--current"),
    previous: read("--previous"),
    document: read("--document"),
    section: read("--section"),
    passage: read("--passage"),
    background: read("--background"),
    dark: canvas.closest(".dark") !== null,
  };
}

type Context = CanvasRenderingContext2D;

function dot(
  context: Context,
  body: Body,
  radius: number,
  color: string,
  alpha: number,
) {
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.beginPath();
  context.arc(body.x, body.y, radius, 0, Math.PI * 2);
  context.fill();
}

function ring(context: Context, body: Body, radius: number, color: string) {
  context.globalAlpha = 0.72;
  context.strokeStyle = color;
  context.lineWidth = 1.25;
  context.beginPath();
  context.arc(body.x, body.y, radius, 0, Math.PI * 2);
  context.stroke();
}

const glowing = (body: Body) => body.major && body.on && body.visible;

// Tones are #rrggbb, so appending 00 gives the same colour transparent.
function glow(context: Context, { bodies, camera, tones }: Scene) {
  const scale = scaleOf(camera.width, camera.height);
  const radius = Math.min(230, scale * 0.56 * camera.zoom);
  for (const body of bodies.filter(glowing)) {
    const { x, y } = body;
    const color = tones[body.node.kind];
    const fill = context.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, color);
    fill.addColorStop(1, color + "00");
    context.globalAlpha = tones.dark ? 0.17 : 0.095;
    context.fillStyle = fill;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
}

const touched = (scene: Scene, body: Body) =>
  body === scene.hover || (body === scene.selected && body !== scene.root);

// Lit edges between two Licitaciones or documents fade with length and depth.
function depthAlpha(scene: Scene, a: Body, b: Body) {
  const length = Math.hypot(a.x - b.x, a.y - b.y);
  const near = Math.min(1, (80 * scene.camera.zoom) / length);
  const base = scene.tones.dark ? 0.29 : 0.24;
  return clamp(base * near * (a.factor + b.factor - 1), 0.036, 0.42);
}

function edgeAlpha(scene: Scene, a: Body, b: Body, minor: boolean) {
  if (!a.on || !b.on) return 0.032;
  return minor ? 0.49 : depthAlpha(scene, a, b);
}

function edgeStyle(scene: Scene, a: Body, b: Body) {
  if (touched(scene, a) || touched(scene, b))
    return { alpha: 0.75, width: 1.4 };
  const minor = !a.major && !b.major;
  return { alpha: edgeAlpha(scene, a, b, minor), width: minor ? 1.15 : 0.76 };
}

function offscreen({ camera }: Scene, a: Body, b: Body) {
  const outside = (low: number, high: number, size: number) =>
    high < 0 || low > size;
  return (
    outside(Math.min(a.x, b.x), Math.max(a.x, b.x), camera.width) ||
    outside(Math.min(a.y, b.y), Math.max(a.y, b.y), camera.height)
  );
}

function drawEdges(context: Context, scene: Scene) {
  context.lineCap = "round";
  for (const [a, b] of scene.edges) {
    if (offscreen(scene, a, b)) continue;
    const { alpha, width } = edgeStyle(scene, a, b);
    context.globalAlpha = alpha;
    context.lineWidth = width;
    context.strokeStyle = scene.tones[b.node.kind];
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
}

function drawMinor(context: Context, { bodies, tones }: Scene) {
  const minor = bodies.filter((body) => !body.major && body.visible);
  minor.sort((a, b) => a.factor - b.factor);
  for (const body of minor) {
    const color = tones[body.node.kind];
    if (!body.on) {
      dot(context, body, body.radius, color, 0.145);
      continue;
    }
    if (body.radius > 2.75) dot(context, body, body.radius + 1.6, color, 0.12);
    const alpha = clamp(0.73 + (body.factor - 1) * 1.95, 0.26, 1);
    dot(context, body, body.radius, color, alpha);
  }
}

const looks = {
  hot: { halo: 0.18, core: 1 },
  on: { halo: 0.105, core: 1 },
  off: { halo: 0.055, core: 0.45 },
};

const lookOf = (body: Body) => (body.on ? looks.on : looks.off);

function drawRinged(context: Context, scene: Scene, body: Body) {
  const hot = body === scene.selected || body === scene.hover;
  const look = hot ? looks.hot : lookOf(body);
  const color = scene.tones[body.node.kind];
  const radius = hot ? Math.max(6, body.radius) : body.radius;
  dot(context, body, radius + 5, color, look.halo);
  dot(context, body, radius + 1.6, scene.tones.background, 1);
  dot(context, body, radius, color, look.core);
  if (!hot) return;
  dot(context, body, radius * 0.32, scene.tones.background, 0.98);
  ring(context, body, radius + 6, color);
}

function drawMajor(context: Context, scene: Scene) {
  const front = new Set(scene.bodies.filter((body) => body.major));
  for (const body of [scene.selected, scene.hover]) if (body) front.add(body);
  for (const body of front) if (body.visible) drawRinged(context, scene, body);
}

export function paint(context: Context, scene: Scene) {
  const { camera, ratio } = scene;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, camera.width, camera.height);
  glow(context, scene);
  drawEdges(context, scene);
  drawMinor(context, scene);
  drawMajor(context, scene);
  context.globalAlpha = 1;
}

const inside = ({ width, height }: Camera, x: number, y: number) =>
  x > -20 && x < width + 20 && y > -20 && y < height + 20;

// A section or Cita stays lit while its parent is on the selection path.
function lit(body: Body, path: Set<string>) {
  if (path.has(body.node.key)) return true;
  return !body.major && path.has(body.parent ?? "");
}

// Project a body for this frame: screen position, size and whether it is lit.
export function locate(body: Body, camera: Camera, path: Set<string>) {
  const { x, y, factor } = project(body.point, camera);
  const narrow = camera.width < 500 ? 0.83 : 1;
  const size = kinds[body.node.kind].size * factor ** 2.25 * narrow;
  Object.assign(body, {
    x,
    y,
    factor,
    u: (x - camera.width * 0.5 - camera.panX) / camera.zoom,
    v: (y - camera.height * 0.48 - camera.panY) / camera.zoom,
    visible: inside(camera, x, y),
    radius: clamp(size * camera.zoom ** 0.41, 0.65, body.major ? 14 : 8),
    on: lit(body, path),
  });
}
