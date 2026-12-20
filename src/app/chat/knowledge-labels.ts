import { kindOrder, shownAt, type Level } from "./graph";
import { clamp, type Body, type Scene } from "./knowledge-paint";

// Labels over the canvas, as in the demo: real buttons, at most 15 (8 on a
// narrow canvas), each below or above its dot and never over another. The
// selection comes first, then the Licitaciones and documents of the level,
// then at the detail level the lit sections and Citas, front first. They
// leave the tab order: the list mode is the keyboard path.

const height = 21;

type Box = { left: number; top: number; width: number };

const truncate = (text: string) =>
  text.length > 35 ? text.slice(0, 33) + "…" : text;

const overlaps = (box: Box, left: number, top: number, width: number) =>
  left < box.left + box.width + 3 &&
  left + width > box.left - 3 &&
  top < box.top + height + 2 &&
  top + height > box.top - 2;

const order = (a: Body, b: Body) =>
  kindOrder.indexOf(a.node.kind) - kindOrder.indexOf(b.node.kind);

function candidates({ bodies, selected }: Scene, level: Level) {
  const shown = bodies.filter(
    (body) => body.major && shownAt(body.node.kind, level),
  );
  shown.sort(order);
  const detail =
    level === 2 ? bodies.filter((body) => !body.major && body.on) : [];
  detail.sort((a, b) => b.factor - a.factor);
  const first = selected ? [selected] : [];
  return new Set([...first, ...shown, ...detail]);
}

function font(body: Body, narrow: boolean) {
  const primary = body.major && body.node.kind !== "document";
  const size = narrow ? 11 : primary ? 13 : 12;
  return { primary, size, css: `${primary ? 600 : 500} ${size}px system-ui` };
}

const limitOf = ({ camera }: Scene) => (camera.width < 500 ? 8 : 15);

export class Labels {
  private buttons = new Map<string, HTMLButtonElement>();

  constructor(
    private layer: HTMLElement,
    private choose: (key: string) => void,
    private hover: (body: Body | null) => void,
  ) {}

  place(context: CanvasRenderingContext2D, scene: Scene, level: Level) {
    const limit = limitOf(scene);
    const taken: Box[] = [];
    const used = new Set<string>();
    for (const body of candidates(scene, level)) {
      if (used.size >= limit) break;
      const box = this.fit(context, scene, level, body, taken);
      if (!box) continue;
      taken.push(box);
      used.add(body.node.key);
      this.show(scene, body, box);
    }
    for (const [key, button] of this.buttons) button.hidden = !used.has(key);
  }

  clear() {
    this.layer.replaceChildren();
    this.buttons.clear();
  }

  private fit(
    context: CanvasRenderingContext2D,
    { camera }: Scene,
    level: Level,
    body: Body,
    taken: Box[],
  ): Box | null {
    if (!body.visible || body.x < 4 || body.x > camera.width - 4) return null;
    context.font = font(body, camera.width < 520).css;
    const text = truncate(body.node.label);
    const width = Math.ceil(context.measureText(text).width) + 12;
    const left = clamp(body.x - width / 2, 5, camera.width - width - 5);
    const gap = body.radius + 5;
    const top = [body.y + gap, body.y - gap - height].find(
      (y) =>
        y > (level ? 38 : 3) &&
        y + height < camera.height - 49 &&
        !taken.some((box) => overlaps(box, left, y, width)),
    );
    return top === undefined ? null : { left, top, width };
  }

  private show({ camera, selected }: Scene, body: Body, box: Box) {
    const button = this.button(body);
    const text = truncate(body.node.label);
    if (button.textContent !== text) button.textContent = text;
    const { primary, size } = font(body, camera.width < 520);
    button.hidden = false;
    button.dataset.primary = String(primary);
    button.dataset.active = String(body.on);
    button.style.fontSize = size + "px";
    button.style.transform = `translate(${Math.round(box.left)}px,${Math.round(box.top)}px)`;
    button.setAttribute("aria-pressed", String(body === selected));
  }

  private button(body: Body) {
    const known = this.buttons.get(body.node.key);
    if (known) return known;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "vertex";
    button.tabIndex = -1;
    button.dataset.kind = body.node.kind;
    button.title = body.node.title;
    button.onclick = () => this.choose(body.node.key);
    button.onmouseenter = () => this.hover(body);
    button.onmouseleave = () => this.hover(null);
    this.layer.appendChild(button);
    this.buttons.set(body.node.key, button);
    return button;
  }
}
