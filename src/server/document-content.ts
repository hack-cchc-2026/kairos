import { z } from "zod";
import { draft } from "../shared/contracts";
import {
  colorValue,
  fontName,
  maxDocumentLength,
  univerBody,
  type Bullet,
  type ListType,
  type ParagraphStyle,
  type TextStyle,
  type UniverBody,
} from "../shared/univer";

const styles = [
  "normal",
  "title",
  "subtitle",
  "heading1",
  "heading2",
  "heading3",
  "heading4",
  "heading5",
] as const;
const aligns = { left: 1, center: 2, right: 3, justify: 4 } as const;
const lists = {
  bullet: "BULLET_LIST",
  numbered: "ORDER_LIST",
  checklist: "CHECK_LIST",
  checked: "CHECK_LIST_CHECKED",
} as const;
type Style = (typeof styles)[number];
type Align = keyof typeof aligns;
type ListKind = keyof typeof lists;

const run = z.strictObject({
  text: z
    .string()
    .min(1)
    .max(maxDocumentLength)
    // Chat Completions rejects Unicode property escapes in tool patterns.
    .refine(
      (text) => /^(?:[^\p{Cc}\p{Cs}]|\t)+$/u.test(text),
      "A run holds one line of text.",
    ),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strike: z.boolean().optional(),
  script: z.enum(["sub", "super"]).optional(),
  font: fontName.optional(),
  size: z.number().min(1).max(400).optional(),
  color: colorValue.optional(),
  highlight: colorValue.optional(),
});
const paragraph = z.strictObject({
  id: z.string().max(64).optional(),
  style: z.enum(styles).optional(),
  align: z.enum(["left", "center", "right", "justify"]).optional(),
  list: z.enum(["bullet", "numbered", "checklist", "checked"]).optional(),
  level: z.number().int().min(0).max(8).optional(),
  runs: z.array(run).max(maxDocumentLength),
});
export const documentContent = z.strictObject({
  title: draft.shape.title,
  paragraphs: z.array(paragraph).min(1).max(maxDocumentLength),
});
export type DocumentContent = z.infer<typeof documentContent>;
type Paragraph = DocumentContent["paragraphs"][number];
type Run = Paragraph["runs"][number];
type Stored = UniverBody["paragraphs"][number];

const one = (on?: boolean) => (on ? (1 as const) : undefined);
const line = (on?: boolean) => (on ? { s: 1 as const } : undefined);
const paint = (rgb?: string) => (rgb ? { rgb } : undefined);
const textStyle = (run: Run): TextStyle => ({
  bl: one(run.bold),
  it: one(run.italic),
  ul: line(run.underline),
  st: line(run.strike),
  va: run.script && ({ sub: 2, super: 3 } as const)[run.script],
  ff: run.font,
  fs: run.size,
  cl: paint(run.color),
  bg: paint(run.highlight),
});
const styled = ({ ts }: { ts: TextStyle }) =>
  Object.values(ts).some((value) => value !== undefined);

const isOn = (value?: number) => value === 1 || undefined;
const lineOn = (decoration?: { s: number }) => isOn(decoration?.s);
const rgbOf = (color?: { rgb: string } | null) => color?.rgb;
const scripts = { 1: undefined, 2: "sub", 3: "super" } as const;
const runOf = (text: string, ts: TextStyle = {}): Run => ({
  text,
  bold: isOn(ts.bl),
  italic: isOn(ts.it),
  underline: lineOn(ts.ul),
  strike: lineOn(ts.st),
  script: scripts[ts.va ?? 1],
  font: ts.ff ?? undefined,
  size: ts.fs,
  color: rgbOf(ts.cl),
  highlight: rgbOf(ts.bg),
});

const styleOf = (type = 0): Style | undefined =>
  type > 1 ? styles[type - 1] : undefined;
const styleType = (style?: Style) =>
  style && style !== "normal" ? styles.indexOf(style) + 1 : undefined;
const alignOf = (value = 0): Align | undefined =>
  value > 3 ? "justify" : (["left", "center", "right"] as const)[value - 1];
function kindOf(type: ListType): ListKind {
  if (type === "CHECK_LIST") return "checklist";
  if (type === "CHECK_LIST_CHECKED") return "checked";
  return type.startsWith("BULLET") ? "bullet" : "numbered";
}
const family = (kind: ListKind) => (kind === "checked" ? "checklist" : kind);

function formatOf({ paragraphStyle = {}, bullet }: Stored) {
  return {
    style: styleOf(paragraphStyle.namedStyleType),
    align: alignOf(paragraphStyle.horizontalAlign),
    list: bullet ? kindOf(bullet.listType) : undefined,
    level: bullet?.nestingLevel || undefined,
  };
}
function runsOf(
  text: string,
  styleAt: (TextStyle | undefined)[],
  start: number,
  end: number,
) {
  const runs: Run[] = [];
  for (let i = start, j = i; i < end; i = j) {
    while (j < end && styleAt[j] === styleAt[i]) j++;
    runs.push(runOf(text.slice(i, j), styleAt[i]));
  }
  return runs;
}

export function toContent(body: UniverBody): Paragraph[] {
  const styleAt = new Array<TextStyle | undefined>(body.dataStream.length);
  for (const { st, ed, ts = {} } of body.textRuns) styleAt.fill(ts, st, ed);
  let start = 0;
  return body.paragraphs.map((p) => {
    const runs = runsOf(body.dataStream, styleAt, start, p.startIndex);
    start = p.startIndex + 1;
    return { id: p.paragraphId, ...formatOf(p), runs };
  });
}

function freshIds(prefix: string, taken: Set<string>) {
  let n = 0;
  return () => {
    let id: string;
    do id = prefix + ++n;
    while (taken.has(id));
    taken.add(id);
    return id;
  };
}

const inFamily = (kind: ListKind, b?: Bullet | null) =>
  b && family(kindOf(b.listType)) === family(kind) ? b : undefined;
const listTypeOf = (kind: ListKind, candidates: (Bullet | undefined)[]) =>
  candidates.find((b) => b && kindOf(b.listType) === kind)?.listType ??
  lists[kind];

function bulletOf(
  kind: ListKind,
  level: number,
  kept: Bullet | null | undefined,
  previous: Bullet | null | undefined,
  newList: () => string,
): Bullet {
  const base = inFamily(kind, kept);
  const neighbour = inFamily(kind, previous);
  return {
    ...base,
    listType: listTypeOf(kind, [base, neighbour]),
    listId: (base ?? neighbour)?.listId ?? newList(),
    nestingLevel: level,
  };
}

function paragraphStyleOf(p: Paragraph, kept: ParagraphStyle = {}) {
  const named = kept.namedStyleType;
  const align = kept.horizontalAlign;
  return {
    ...kept,
    namedStyleType:
      styleOf(named) === styleOf(styleType(p.style))
        ? named
        : styleType(p.style),
    horizontalAlign:
      alignOf(align) === p.align ? align : p.align && aligns[p.align],
  };
}

const bulletFor = (
  p: Paragraph,
  kept: Bullet | null | undefined,
  previous: Bullet | null | undefined,
  newList: () => string,
) => p.list && bulletOf(p.list, p.level ?? 0, kept, previous, newList);

type Ids = { paragraph: () => string; list: () => string };
function paragraphOf(
  p: Paragraph,
  kept: Stored | undefined,
  previous: Bullet | null | undefined,
  ids: Ids,
  startIndex: number,
): Stored {
  return {
    startIndex,
    paragraphId: kept?.paragraphId ?? ids.paragraph(),
    paragraphStyle: paragraphStyleOf(p, kept?.paragraphStyle),
    bullet: bulletFor(p, kept?.bullet, previous, ids.list),
  };
}

function startFrom(base?: UniverBody) {
  const paragraphs = base?.paragraphs ?? [];
  const lists = paragraphs.flatMap((p) => p.bullet?.listId ?? []);
  return {
    stored: new Map(paragraphs.map((p) => [p.paragraphId, p])),
    ids: {
      paragraph: freshIds(
        "para_",
        new Set(paragraphs.map((p) => p.paragraphId)),
      ),
      list: freshIds("list_", new Set(lists)),
    },
    sectionId: base?.sectionBreaks[0].sectionId ?? "section_1",
  };
}
function take(stored: Map<string, Stored>, id = "") {
  const kept = stored.get(id);
  stored.delete(id);
  return kept;
}

export function toBody(paragraphs: Paragraph[], base?: UniverBody): UniverBody {
  const { stored, ids, sectionId } = startFrom(base);
  let dataStream = "";
  const textRuns: { st: number; ed: number; ts: TextStyle }[] = [];
  const written: Stored[] = [];
  for (const p of paragraphs) {
    for (const run of p.runs) {
      const st = dataStream.length;
      dataStream += run.text;
      textRuns.push({ st, ed: dataStream.length, ts: textStyle(run) });
    }
    const previous = written.at(-1)?.bullet;
    written.push(
      paragraphOf(p, take(stored, p.id), previous, ids, dataStream.length),
    );
    dataStream += "\r";
  }
  return univerBody.parse({
    dataStream: dataStream + "\n",
    textRuns: textRuns.filter(styled),
    paragraphs: written,
    sectionBreaks: [{ sectionId, startIndex: dataStream.length }],
  });
}
