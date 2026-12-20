import { describe, expect, it } from "vitest";
import {
  validateDocBodyStructure,
  type IDocumentBody,
} from "@univerjs/presets";
import {
  bodyFromText,
  maxDocumentLength,
  plainText,
  univerBody,
} from "../src/shared/univer";
import { editor, formatted } from "./univer-editor";

const parsed = univerBody.parse;

describe("univerBody", () => {
  it("accepts the body the Univer editor returns and keeps its formatting", () => {
    const sdk = formatted();
    const body = parsed(sdk);

    expect(plainText(body)).toBe("Plazo\nHola mundo");
    expect(body.paragraphs.map((p) => p.paragraphStyle)).toEqual([
      { namedStyleType: 4 },
      { horizontalAlign: 4 },
    ]);
    expect(body.paragraphs[1].bullet).toEqual({
      listType: "ORDER_LIST",
      listId: "abc123",
      nestingLevel: 0,
    });
    expect(body.textRuns).toEqual([
      { st: 6, ed: 10, ts: { bl: 1 } },
      { st: 11, ed: 16, ts: { it: 1, cl: { rgb: "#c00000" } } },
    ]);
    expect(body.paragraphs.map((p) => p.paragraphId)).toEqual(
      sdk?.paragraphs?.map((p) => p.paragraphId),
    );
  });

  it("stores only the supported fields, never what else the SDK sent", () => {
    const body = parsed({ ...formatted(), payloads: { x: "<script>" } });

    expect(Object.keys(body).sort()).toEqual([
      "dataStream",
      "paragraphs",
      "sectionBreaks",
      "textRuns",
    ]);
    expect(JSON.stringify(body)).not.toMatch(/textFill|sId|payloads|script/);
  });

  it("is a body the editor validates, opens and keeps editing within the subset", () => {
    const body = parsed(formatted());
    const sdk: IDocumentBody = body;

    expect(validateDocBodyStructure(sdk)).toEqual([]);
    const doc = editor(sdk);
    doc.edit((text) => text.insert(1, { dataStream: "¡" }));
    expect(plainText(parsed(doc.body()))).toBe("¡Plazo\nHola mundo");
  });

  it("accepts an empty editor document", () => {
    const body = parsed(editor().body());

    expect(plainText(body)).toBe("");
    expect(body.paragraphs).toHaveLength(1);
  });

  const single = (text: string) => ({
    dataStream: text + "\r\n",
    paragraphs: [{ startIndex: text.length, paragraphId: "para_a" }],
    sectionBreaks: [{ sectionId: "section_a", startIndex: text.length + 1 }],
  });
  it("accepts tabs, accents and emoji up to the length limit", () => {
    expect(plainText(parsed(single("Tab\tsí 😀")))).toBe("Tab\tsí 😀");
    expect(
      univerBody.safeParse(single("a".repeat(maxDocumentLength - 2))).success,
    ).toBe(true);
  });

  const valid = () => parsed(formatted());
  it.each<[string, () => { dataStream: string }]>([
    [
      "no closing section",
      () => ({ ...valid(), dataStream: valid().dataStream.slice(0, -1) }),
    ],
    [
      "a paragraph that points away from its mark",
      () => {
        const b = valid();
        return {
          ...b,
          paragraphs: [{ ...b.paragraphs[0], startIndex: 4 }, b.paragraphs[1]],
        };
      },
    ],
    [
      "a paragraph mark without paragraph",
      () => ({ ...valid(), paragraphs: valid().paragraphs.slice(1) }),
    ],
    [
      "repeated paragraph ids",
      () => ({
        ...valid(),
        paragraphs: valid().paragraphs.map((p) => ({
          ...p,
          paragraphId: "para_same",
        })),
      }),
    ],
    ["no section breaks", () => ({ ...valid(), sectionBreaks: [] })],
    ["a section break inside the text", () => single("Plazo\nHola")],
    ["a control character", () => single("Hola\u0007")],
    ["a broken character", () => single("\ud800")],
    [
      "a run past the end",
      () => ({ ...valid(), textRuns: [{ st: 0, ed: 19 }] }),
    ],
    ["an empty run", () => ({ ...valid(), textRuns: [{ st: 3, ed: 3 }] })],
    [
      "overlapping runs",
      () => ({
        ...valid(),
        textRuns: [
          { st: 0, ed: 5 },
          { st: 4, ed: 8 },
        ],
      }),
    ],
    [
      "a table",
      () => ({
        ...single("Hola"),
        tables: [{ startIndex: 0, endIndex: 1, tableId: "t" }],
      }),
    ],
    [
      "a link",
      () => ({
        ...single("Hola"),
        customRanges: [
          {
            startIndex: 0,
            endIndex: 3,
            rangeId: "r",
            rangeType: 0,
            properties: { url: "javascript:alert(1)" },
          },
        ],
      }),
    ],
    [
      "a list the document does not define",
      () => {
        const b = valid();
        return {
          ...b,
          paragraphs: [
            b.paragraphs[0],
            {
              ...b.paragraphs[1],
              bullet: { listType: "mso-list", listId: "l", nestingLevel: 0 },
            },
          ],
        };
      },
    ],
    [
      "a color that is not a color",
      () => ({
        ...valid(),
        textRuns: [
          { st: 0, ed: 5, ts: { cl: { rgb: "red;background:url(x)" } } },
        ],
      }),
    ],
    [
      "a document over the limit",
      () => single("a".repeat(maxDocumentLength - 1)),
    ],
  ])("refuses %s", (_, body) => {
    expect(univerBody.safeParse(body()).success).toBe(false);
  });
});

describe("bodyFromText", () => {
  it("reads a revision saved as plain text as one paragraph per line", () => {
    const body = bodyFromText("Primera línea\nSegunda\r\n\nCuarta\u0007");

    expect(plainText(body)).toBe("Primera línea\nSegunda\n\nCuarta");
    expect(body.paragraphs).toHaveLength(4);
    expect(univerBody.parse(body)).toEqual(body);
    expect(validateDocBodyStructure(body)).toEqual([]);
  });

  it("converts the longest body the plain contract allowed", () => {
    const body = bodyFromText("a".repeat(50_000));

    expect(univerBody.parse(body)).toEqual(body);
  });
});
