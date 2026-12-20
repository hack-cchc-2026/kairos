import { z } from "zod";

// Univer Docs holds a document body as one string, dataStream, where "\r"
// closes a paragraph and the final "\n" closes the section, plus ranges that
// point into it. KAI and Bob store the subset below: paragraphs of styled
// text, headings and lists. Parsing drops SDK fields outside the subset and
// refuses content it cannot keep, such as tables, images, links or comments.

export const maxDocumentLength = 60_000;

const flag = z.union([z.literal(0), z.literal(1)]);
const index = z.number().int().nonnegative();
// The color forms Univer writes. Nothing else reaches a renderer.
export const colorValue = z
  .string()
  .regex(
    /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|rgba?\(\s*\d{1,3}(\s*,\s*\d{1,3}){2}(\s*,\s*(0|1|0?\.\d+))?\s*\))$/i,
  );
export const fontName = z
  .string()
  .trim()
  .min(1)
  .max(100)
  // Keep Unicode checks local to avoid exporting them as tool patterns.
  .refine((font) => /^[^\p{Cc}<>{};]+$/u.test(font));
const color = z.object({ rgb: colorValue });
const decoration = z.object({ s: flag });
const textStyle = z.object({
  ff: fontName.nullish(),
  fs: z.number().min(1).max(400).optional(),
  it: flag.optional(),
  bl: flag.optional(),
  ul: decoration.optional(),
  st: decoration.optional(),
  bg: color.nullish(),
  cl: color.nullish(),
  va: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullish(),
});
export type TextStyle = z.output<typeof textStyle>;

const measure = z.object({
  v: z.number().min(-10_000).max(10_000),
  u: z.number().int().min(0).max(4).optional(),
});
const paragraphStyle = z.object({
  namedStyleType: z.number().int().min(0).max(8).optional(),
  horizontalAlign: z.number().int().min(0).max(6).optional(),
  lineSpacing: z.number().min(0).max(100).optional(),
  spacingRule: z.number().int().min(0).max(2).optional(),
  spaceAbove: measure.optional(),
  spaceBelow: measure.optional(),
  indentFirstLine: measure.optional(),
  hanging: measure.optional(),
  indentStart: measure.optional(),
  indentEnd: measure.optional(),
  textStyle: textStyle.optional(),
});
export type ParagraphStyle = z.output<typeof paragraphStyle>;

// Univer's preset lists, the only ones a body can use without its own
// list definitions.
export const presetListTypes = [
  "BULLET_LIST",
  "BULLET_LIST_1",
  "BULLET_LIST_2",
  "BULLET_LIST_3",
  "BULLET_LIST_4",
  "BULLET_LIST_5",
  "ORDER_LIST",
  "ORDER_LIST_1",
  "ORDER_LIST_2",
  "ORDER_LIST_3",
  "ORDER_LIST_4",
  "ORDER_LIST_5",
  "ORDER_LIST_QUICK_2",
  "ORDER_LIST_QUICK_3",
  "ORDER_LIST_QUICK_4",
  "ORDER_LIST_QUICK_5",
  "ORDER_LIST_QUICK_6",
  "CHECK_LIST",
  "CHECK_LIST_CHECKED",
] as const;
export type ListType = (typeof presetListTypes)[number];
const id = z.string().regex(/^[\w-]{1,64}$/);
const bullet = z.object({
  listType: z.enum(presetListTypes),
  listId: id,
  nestingLevel: z.number().int().min(0).max(8),
  startNumber: z.number().int().min(0).max(100_000).optional(),
  textStyle: textStyle.optional(),
});
export type Bullet = z.output<typeof bullet>;
const paragraph = z.object({
  startIndex: index,
  // Univer replaces any paragraph id without this prefix when it loads.
  paragraphId: z.string().regex(/^para_[\w-]{1,59}$/),
  paragraphStyle: paragraphStyle.optional(),
  bullet: bullet.nullish(),
});
const textRun = z.object({ st: index, ed: index, ts: textStyle.optional() });
const sectionBreak = z.object({ sectionId: id, startIndex: index });
const none = z.tuple([]).optional();

type Ranges = {
  dataStream: string;
  textRuns: z.output<typeof textRun>[];
  paragraphs: z.output<typeof paragraph>[];
  sectionBreaks: z.output<typeof sectionBreak>[];
};
const rules: [keyof Ranges, string, (body: Ranges) => boolean][] = [
  [
    "paragraphs",
    "Each paragraph mark needs its paragraph.",
    ({ dataStream, paragraphs }) => {
      const marks = [...dataStream.matchAll(/\r/g)];
      return (
        marks.length === paragraphs.length &&
        paragraphs.every((p, i) => p.startIndex === marks[i].index)
      );
    },
  ],
  [
    "paragraphs",
    "Paragraph ids repeat.",
    ({ paragraphs }) =>
      new Set(paragraphs.map((p) => p.paragraphId)).size === paragraphs.length,
  ],
  [
    "sectionBreaks",
    "Only the last character closes the section.",
    ({ dataStream, sectionBreaks }) =>
      dataStream.indexOf("\n") === dataStream.length - 1 &&
      sectionBreaks[0]?.startIndex === dataStream.length - 1,
  ],
  [
    "textRuns",
    "Text runs overlap or leave the text.",
    ({ dataStream, textRuns }) =>
      textRuns.every(
        ({ st, ed }, i) =>
          st >= (textRuns[i - 1]?.ed ?? 0) &&
          st < ed &&
          ed <= dataStream.length,
      ),
  ],
];
function checkRanges(body: Ranges, context: z.RefinementCtx) {
  for (const [path, message, holds] of rules)
    if (!holds(body))
      context.addIssue({ code: "custom", path: [path], message });
}

export const univerBodyWithLimit = (maxLength: number) =>
  z
    .object({
      dataStream: z
        .string()
        .max(maxLength)
        .regex(/^(?:[^\p{Cc}\p{Cs}]|[\t\r\n])*\r\n$/u),
      textRuns: z.array(textRun).max(maxLength).default([]),
      paragraphs: z.array(paragraph).min(1).max(maxLength),
      sectionBreaks: z.array(sectionBreak).length(1),
      tables: none,
      customBlocks: none,
      customRanges: none,
      customDecorations: none,
      blockRanges: none,
      columnGroups: none,
    })
    .superRefine(checkRanges)
    .transform(
      ({ dataStream, textRuns, paragraphs, sectionBreaks }): Ranges => ({
        dataStream,
        textRuns,
        paragraphs,
        sectionBreaks,
      }),
    );
export const univerBody = univerBodyWithLimit(maxDocumentLength);
export type UniverBody = z.output<typeof univerBody>;

export const plainText = (body: UniverBody) =>
  body.dataStream.slice(0, -2).replaceAll("\r", "\n");

export function bodyFromText(text: string): UniverBody {
  const lines = text.replace(/(?![\t\r\n])\p{Cc}/gu, "").split(/\r\n|\r|\n/);
  let dataStream = "";
  const paragraphs = lines.map((line, i) => {
    dataStream += line;
    const startIndex = dataStream.length;
    dataStream += "\r";
    return { startIndex, paragraphId: "para_" + (i + 1) };
  });
  return {
    dataStream: dataStream + "\n",
    textRuns: [],
    paragraphs,
    sectionBreaks: [{ sectionId: "section_1", startIndex: dataStream.length }],
  };
}
