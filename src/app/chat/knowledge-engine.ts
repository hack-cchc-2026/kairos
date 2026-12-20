import type { NodeKind } from "@/workspace/model";
import {
  kinds,
  levelAt,
  levels,
  nearest,
  selectionPath,
  type Camera,
  type GraphIndex,
  type Level,
  type Point,
} from "./graph";
import { Labels } from "./knowledge-labels";
import {
  destination,
  drift,
  glide,
  home,
  zoomAround,
  zoomRange,
  type Aim,
  type Flight,
} from "./knowledge-camera";
import {
  clamp,
  locate,
  paint,
  readTones,
  type Body,
  type Scene,
} from "./knowledge-paint";

// The demo's canvas renderer (examples/workspaces, function bR), typed and
// split. The engine owns the camera, the pointer and the frame loop, and
// reports selection, level and spin to the React view.

type Drag = {
  x: number;
  y: number;
  moved: boolean;
  pan: boolean;
  span: number;
};
export type EngineParts = {
  canvas: HTMLCanvasElement;
  labels: HTMLElement;
  tip: HTMLElement;
};
export type EngineEvents = {
  choose: (key: string) => void;
  level: (level: Level) => void;
  spin: (on: boolean) => void;
};

// How far a selection zooms in, by kind.
const focus: Record<NodeKind, number> = {
  current: 1,
  previous: 1.85,
  document: 1.85,
  section: 3.45,
  passage: 3.45,
};

export class GraphEngine {
  private bodies: Body[];
  private byKey: Map<string, Body>;
  private edges: [Body, Body][];
  private root: Body | undefined;
  private camera: Camera = { ...home, width: 0, height: 0 };
  private ratio = 1;
  private spinning: boolean;
  private clock = 0;
  private last = 0;
  private frameId = 0;
  private stopped = false;
  private selected: Body | undefined;
  private path = new Set<string>();
  private hover: Body | null = null;
  private drag: Drag | null = null;
  private flight: Flight | null = null;
  private level: Level = 0;
  private pointers = new Map<number, [number, number]>();
  private labels: Labels;
  private context: CanvasRenderingContext2D | null;
  private reduced: MediaQueryList;
  private resize: ResizeObserver;
  private listeners = new AbortController();

  // Keyboard on the canvas: arrows turn, plus and minus zoom, Home resets.
  private keys = new Map<string, () => void>([
    ["ArrowLeft", () => this.turn(-0.16, 0)],
    ["ArrowRight", () => this.turn(0.16, 0)],
    ["ArrowUp", () => this.turn(0, -0.16)],
    ["ArrowDown", () => this.turn(0, 0.16)],
    ["+", () => this.zoomBy(1.45)],
    ["-", () => this.zoomBy(1 / 1.45)],
    ["Home", () => this.reset()],
  ]);

  constructor(
    private parts: EngineParts,
    private index: GraphIndex,
    points: Map<string, Point>,
    private events: EngineEvents,
  ) {
    this.bodies = [...index.nodes.values()].map((node) => ({
      node,
      parent: index.parent.get(node.key),
      point: points.get(node.key) ?? [0, 0, 0],
      major: kinds[node.kind].level < 2,
      x: 0,
      y: 0,
      u: 0,
      v: 0,
      factor: 1,
      radius: 1,
      visible: false,
      on: true,
    }));
    this.byKey = new Map(this.bodies.map((body) => [body.node.key, body]));
    this.edges = [...index.neighbors].flatMap(([from, list]) =>
      list.flatMap((to) => this.pair(from, to)),
    );
    this.root = this.bodies.find(({ node }) => node.kind === "current");
    this.labels = new Labels(parts.labels, events.choose, (body) =>
      this.hoverOn(body),
    );
    this.context = parts.canvas.getContext("2d");
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)");
    this.spinning = !this.reduced.matches;
    events.spin(this.spinning);
    this.listen();
    this.resize = new ResizeObserver(([entry]) => this.fit(entry.contentRect));
    this.resize.observe(parts.canvas);
  }

  // Each undirected edge once, from the earlier key.
  private pair(from: string, to: string): [Body, Body][] {
    const a = this.byKey.get(from);
    const b = this.byKey.get(to);
    return a && b && from < to ? [[a, b]] : [];
  }

  private listen() {
    const { canvas } = this.parts;
    const { signal } = this.listeners;
    canvas.addEventListener("pointerdown", this.down, { signal });
    canvas.addEventListener("pointermove", this.move, { signal });
    canvas.addEventListener("pointerup", this.up, { signal });
    canvas.addEventListener("pointercancel", this.up, { signal });
    canvas.addEventListener("pointerleave", this.leave, { signal });
    canvas.addEventListener("wheel", this.wheel, { signal, passive: false });
    canvas.addEventListener("keydown", this.key, { signal });
  }

  private fit(rect: DOMRectReadOnly) {
    const { camera } = this;
    const grow = camera.width ? rect.width / camera.width : 1;
    Object.assign(camera, {
      width: rect.width,
      height: rect.height,
      panX: camera.panX * grow,
      panY: camera.panY * grow,
    });
    this.ratio = Math.min(2, devicePixelRatio || 1);
    this.parts.canvas.width = rect.width * this.ratio;
    this.parts.canvas.height = rect.height * this.ratio;
    this.schedule();
  }

  // Controls for the React view.

  select(key: string) {
    const body = this.byKey.get(key);
    if (!body || body === this.selected) return;
    const first = !this.selected;
    this.selected = body;
    this.path = selectionPath(this.index, key);
    if (!first) this.focusOn(body);
    this.schedule();
  }

  zoomBy(factor: number) {
    const zoom = this.camera.zoom * factor;
    this.flyTo(clamp(zoom, zoomRange.min, zoomRange.max), { to: "here" });
  }

  // Level 0 shows the whole cloud around the Licitación; the others zoom on
  // the selection.
  setLevel(level: Level) {
    if (level === 0 && this.root) this.events.choose(this.root.node.key);
    const body = level === 0 ? this.root : this.selected;
    this.flyTo(levels[level].zoom, this.aimAt(body));
  }

  reset() {
    this.setLevel(0);
  }

  toggleSpin() {
    this.spinning = !this.spinning;
    this.events.spin(this.spinning);
    this.schedule();
  }

  destroy() {
    this.stopped = true;
    cancelAnimationFrame(this.frameId);
    this.resize.disconnect();
    this.listeners.abort();
    this.labels.clear();
  }

  // Camera.

  private stopSpin() {
    if (!this.spinning) return;
    this.spinning = false;
    this.events.spin(false);
  }

  private aimAt(body: Body | undefined): Aim {
    if (!body || body === this.root) return { to: "home" };
    return { to: "node", u: body.u, v: body.v };
  }

  private focusOn(body: Body) {
    const zoom = Math.max(this.camera.zoom, focus[body.node.kind]);
    this.flyTo(body === this.root ? 1 : zoom, this.aimAt(body));
  }

  private flyTo(zoom: number, aim: Aim) {
    this.stopSpin();
    this.leave();
    const to = destination(this.camera, zoom, aim);
    this.flight = { from: { ...this.camera }, to, at: performance.now() };
    this.schedule();
  }

  private turn(yaw: number, pitch: number) {
    this.camera.yaw += yaw;
    this.camera.pitch += pitch;
    this.schedule();
  }

  // Zoom around a point of the canvas.
  private zoomAt(zoom: number, x: number, y: number) {
    Object.assign(this.camera, zoomAround(this.camera, zoom, x, y));
    this.schedule();
  }

  // Frame loop.

  private schedule() {
    if (!this.frameId && !this.stopped)
      this.frameId = requestAnimationFrame(this.frame);
  }

  private frame = (time: number) => {
    this.frameId = 0;
    const { context } = this;
    if (!context || !this.camera.width) return;
    this.advance(time);
    const scene = this.scene();
    paint(context, scene);
    this.labels.place(context, scene, this.level);
    if (this.flight || this.idleSpin()) this.schedule();
  };

  private scene(): Scene {
    const { bodies, edges, camera, ratio, root, selected, hover } = this;
    for (const body of bodies) locate(body, camera, this.path);
    const tones = readTones(this.parts.canvas);
    return { bodies, edges, camera, ratio, root, selected, hover, tones };
  }

  private idleSpin() {
    return this.spinning && !this.hover && !this.drag;
  }

  private advance(time: number) {
    const elapsed = Math.min(48, time - this.last);
    this.last = time;
    if (this.flight) this.glide(this.flight, time);
    else if (this.idleSpin()) this.drift(elapsed);
    const level = levelAt(this.camera.zoom);
    if (level === this.level) return;
    this.level = level;
    this.events.level(level);
  }

  private drift(elapsed: number) {
    this.clock += elapsed * 19e-5;
    Object.assign(this.camera, drift(this.camera, this.clock, elapsed));
  }

  private glide(flight: Flight, time: number) {
    const t = this.reduced.matches ? 1 : clamp((time - flight.at) / 420, 0, 1);
    Object.assign(this.camera, glide(flight, t));
    if (t >= 1) this.flight = null;
  }

  // Pointer.

  private hoverOn(body: Body | null) {
    this.hover = body;
    this.schedule();
  }

  private at(event: PointerEvent | WheelEvent): [number, number] {
    const rect = this.parts.canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  private hit(x: number, y: number, touch: boolean) {
    const spots = this.bodies.flatMap((body) =>
      body.visible
        ? [{ key: body.node.key, x: body.x, y: body.y, radius: body.radius }]
        : [],
    );
    const key = nearest(spots, x, y, touch ? 13 : 6);
    return key === null ? null : (this.byKey.get(key) ?? null);
  }

  private spread() {
    const [[ax, ay], [bx, by]] = [...this.pointers.values()];
    return [Math.hypot(ax - bx, ay - by), (ax + bx) / 2, (ay + by) / 2];
  }

  private down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    this.stopSpin();
    this.flight = null;
    this.leave();
    const [x, y] = this.at(event);
    this.parts.canvas.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, [x, y]);
    const many = this.pointers.size > 1;
    const span = many ? this.spread()[0] : 0;
    this.drag = { x, y, moved: many, pan: event.shiftKey, span };
    this.parts.canvas.style.cursor = "grabbing";
  };

  private move = (event: PointerEvent) => {
    const [x, y] = this.at(event);
    if (!this.drag) return this.point(event, x, y);
    this.pointers.set(event.pointerId, [x, y]);
    if (this.pointers.size > 1) return this.pinch(this.drag);
    this.pull(this.drag, x, y, event.altKey);
  };

  private tipText(body: Body) {
    const parent = body.parent ? this.index.nodes.get(body.parent) : undefined;
    return (parent ? parent.label + " · " : "") + body.node.title;
  }

  // Hover: the tooltip for the node under a mouse or pen.
  private point(event: PointerEvent, x: number, y: number) {
    if (event.pointerType === "touch") return;
    const body = this.hit(x, y, false);
    this.hoverOn(body);
    const { tip, canvas } = this.parts;
    tip.hidden = !body;
    canvas.style.cursor = body ? "pointer" : "grab";
    if (body) this.showTip(body, x, y);
  }

  private showTip(body: Body, x: number, y: number) {
    const { tip } = this.parts;
    const { width, height } = this.camera;
    tip.textContent = this.tipText(body);
    tip.style.left = clamp(x + 12, 4, width - tip.offsetWidth - 6) + "px";
    const top = y - tip.offsetHeight - 10;
    tip.style.top = clamp(top, 4, height - tip.offsetHeight - 6) + "px";
  }

  private pinch(drag: Drag) {
    const [span, x, y] = this.spread();
    this.zoomAt((this.camera.zoom * span) / Math.max(1, drag.span), x, y);
    drag.span = span;
    drag.moved = true;
  }

  // Drag rotates; it pans when zoomed in or with Shift. Alt forces rotation.
  private pans(drag: Drag, alt: boolean) {
    return drag.pan || (this.camera.zoom >= 1.43 && !alt);
  }

  private pull(drag: Drag, x: number, y: number, alt: boolean) {
    const dx = x - drag.x;
    const dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    Object.assign(drag, { moved: true, x, y });
    if (!this.pans(drag, alt)) return this.turn(dx * 0.008, -dy * 0.008);
    this.camera.panX += dx;
    this.camera.panY += dy;
    this.schedule();
  }

  private up = (event: PointerEvent) => {
    const { drag } = this;
    if (!drag) return;
    this.pointers.delete(event.pointerId);
    const [rest] = this.pointers.values();
    if (rest) {
      [drag.x, drag.y] = rest;
      return;
    }
    if (!drag.moved && event.type === "pointerup") this.click(event);
    this.drag = null;
    this.parts.canvas.style.cursor = "grab";
    this.schedule();
  };

  private click(event: PointerEvent) {
    const [x, y] = this.at(event);
    const body = this.hit(x, y, event.pointerType === "touch");
    if (body) this.events.choose(body.node.key);
  }

  private leave = () => {
    this.parts.tip.hidden = true;
    this.hoverOn(null);
  };

  // The wheel zooms around the pointer and lets the page scroll at the ends
  // of the range. Ctrl, which a trackpad pinch sets, zooms faster.
  private atLimit(event: WheelEvent) {
    const { zoom } = this.camera;
    if (event.deltaY > 0) return zoom <= 0.73;
    return event.deltaY < 0 && zoom >= 7;
  }

  private wheel = (event: WheelEvent) => {
    if (!event.ctrlKey && this.atLimit(event)) return;
    event.preventDefault();
    this.stopSpin();
    this.flight = null;
    this.leave();
    const rate = event.ctrlKey ? 0.009 : 0.0026;
    const step = Math.exp(-clamp(event.deltaY, -150, 150) * rate);
    this.zoomAt(this.camera.zoom * step, ...this.at(event));
  };

  private key = (event: KeyboardEvent) => {
    const act = this.keys.get(event.key);
    if (!act) return;
    event.preventDefault();
    this.stopSpin();
    act();
  };
}
