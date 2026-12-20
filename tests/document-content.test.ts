import { describe, expect, it } from "vitest";
import { validateDocBodyStructure } from "@univerjs/presets";
import {
  documentContent,
  toBody,
  toContent,
} from "../src/server/document-content";
import { maxDocumentLength, plainText, univerBody } from "../src/shared/univer";
import { userFormatted } from "./univer-editor";

const user = () => univerBody.parse(userFormatted());
const sent = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe("toBody", () => {
  it("writes the model's paragraphs as a Univer body with their formatting", () => {
    const body = toBody([
      { style: "heading1", runs: [{ text: "Plazo" }] },
      {
        align: "justify",
        runs: [
          { text: "Se entrega en " },
          { text: "30 días", bold: true, color: "#c00000" },
          { text: "." },
        ],
      },
      { list: "numbered", runs: [{ text: "Informe", italic: true }] },
      {
        list: "numbered",
        level: 1,
        runs: [
          {
            text: "Anexo",
            underline: true,
            strike: true,
            script: "super",
            font: "Georgia",
            size: 14,
            highlight: "#fff2cc",
          },
        ],
      },
      { runs: [] },
      { list: "numbered", runs: [{ text: "Otra lista" }] },
      { list: "checked", runs: [{ text: "Hecho" }] },
    ]);

    expect(plainText(body)).toBe(
      "Plazo\nSe entrega en 30 días.\nInforme\nAnexo\n\nOtra lista\nHecho",
    );
    expect(validateDocBodyStructure(body)).toEqual([]);
    expect(univerBody.parse(body)).toEqual(body);
    expect(
      body.paragraphs.map((p) => [
        p.paragraphStyle?.namedStyleType,
        p.paragraphStyle?.horizontalAlign,
        p.bullet?.listType,
        p.bullet?.nestingLevel,
      ]),
    ).toEqual([
      [4, undefined, undefined, undefined],
      [undefined, 4, undefined, undefined],
      [undefined, undefined, "ORDER_LIST", 0],
      [undefined, undefined, "ORDER_LIST", 1],
      [undefined, undefined, undefined, undefined],
      [undefined, undefined, "ORDER_LIST", 0],
      [undefined, undefined, "CHECK_LIST_CHECKED", 0],
    ]);
    const lists = body.paragraphs.map((p) => p.bullet?.listId);
    expect(lists[2]).toBe(lists[3]);
    expect(lists[5]).not.toBe(lists[2]);
    expect(new Set(body.paragraphs.map((p) => p.paragraphId)).size).toBe(7);
    expect(body.textRuns).toEqual([
      { st: 20, ed: 27, ts: { bl: 1, cl: { rgb: "#c00000" } } },
      { st: 29, ed: 36, ts: { it: 1 } },
      {
        st: 37,
        ed: 42,
        ts: {
          ul: { s: 1 },
          st: { s: 1 },
          va: 3,
          ff: "Georgia",
          fs: 14,
          bg: { rgb: "#fff2cc" },
        },
      },
    ]);
  });

  it("refuses a document over the length limit", () => {
    const line = { runs: [{ text: "a".repeat(1000) }] };

    expect(() =>
      toBody(Array.from({ length: maxDocumentLength / 1000 }, () => line)),
    ).toThrow();
  });
});

describe("toContent", () => {
  it("shows the model each paragraph's text and formatting by name, without offsets", () => {
    const content = sent(toContent(user()));

    expect(content).toEqual([
      { id: "para_h", style: "heading1", runs: [{ text: "Alcance" }] },
      {
        id: "para_s",
        runs: [
          { text: "El " },
          {
            text: "contratista",
            font: "Georgia",
            size: 14,
            color: "#1f4e79",
            highlight: "#fff2cc",
            underline: true,
          },
          { text: " entrega" },
        ],
      },
      { id: "para_l1", list: "bullet", runs: [{ text: "Cada mes" }] },
      {
        id: "para_l2",
        list: "bullet",
        level: 1,
        runs: [{ text: "Un informe" }],
      },
    ]);
    const checklist = sent(
      toContent(
        toBody([
          {
            list: "checklist",
            align: "justify",
            runs: [{ text: "Pendiente" }],
          },
          { list: "checked", align: "right", runs: [{ text: "Hecho" }] },
        ]),
      ),
    );
    expect(checklist.map((p) => [p.list, p.align])).toEqual([
      ["checklist", "justify"],
      ["checked", "right"],
    ]);
    const [pending, done] = toBody(checklist).paragraphs;
    expect(done.bullet?.listId).toBe(pending.bullet?.listId);
    expect(
      documentContent.safeParse({ title: "Alcance", paragraphs: content })
        .success,
    ).toBe(true);
  });
});

describe("a revision", () => {
  it("keeps the person's formatting when the model sends the document back unchanged", () => {
    const base = user();

    expect(toBody(sent(toContent(base)), base)).toEqual(base);
  });

  it("keeps what the model cannot name on the paragraphs it keeps or edits", () => {
    const base = user();
    const [heading, spaced, first, second] = sent(toContent(base));
    const body = toBody(
      [
        { ...heading, style: "heading2", align: "center" },
        {
          ...spaced,
          runs: [...spaced.runs, { text: " cada semana", bold: true }],
        },
        first,
        { list: "bullet", runs: [{ text: "Nuevo" }] },
        second,
        { id: "para_unknown", runs: [{ text: "Fin" }] },
        { id: heading.id, runs: [{ text: "Copia" }] },
      ],
      base,
    );
    const [h, s, l1, added, l2, unknown, copy] = body.paragraphs;
    const at = (startIndex: number) => ({ startIndex });

    expect(plainText(body)).toBe(
      "Alcance\nEl contratista entrega cada semana\nCada mes\nNuevo\nUn informe\nFin\nCopia",
    );
    expect(validateDocBodyStructure(body)).toEqual([]);
    expect(h).toEqual({
      ...base.paragraphs[0],
      paragraphStyle: { namedStyleType: 5, horizontalAlign: 2 },
    });
    expect(s).toEqual({ ...base.paragraphs[1], ...at(42) });
    expect(l1).toEqual({ ...base.paragraphs[2], ...at(51) });
    expect(l2).toEqual({ ...base.paragraphs[3], ...at(68) });
    expect(added.bullet).toEqual({
      listType: "BULLET_LIST_3",
      listId: "lst001",
      nestingLevel: 0,
    });
    const ids = body.paragraphs.map((p) => p.paragraphId);
    expect(new Set(ids).size).toBe(7);
    expect(unknown.paragraphId).not.toBe("para_unknown");
    expect(copy.paragraphId).not.toBe(heading.id);
    expect(unknown.paragraphStyle).toEqual({});
    expect(body.textRuns).toEqual([
      { st: 11, ed: 22, ts: base.textRuns[0].ts },
      { st: 30, ed: 42, ts: { bl: 1 } },
    ]);
  });
  it("moves an item to another list without the formatting of its neighbour", () => {
    const base = toBody([
      { list: "bullet", runs: [{ text: "Uno" }] },
      { list: "numbered", runs: [{ text: "Dos" }] },
    ]);
    const decorated = univerBody.parse({
      ...base,
      paragraphs: [
        {
          ...base.paragraphs[0],
          bullet: {
            ...base.paragraphs[0].bullet,
            startNumber: 3,
            textStyle: { fs: 20 },
          },
        },
        base.paragraphs[1],
      ],
    });
    const [one, two] = sent(toContent(decorated));
    const body = toBody([one, { ...two, list: "bullet" }], decorated);

    expect(body.paragraphs[1].bullet).toEqual({
      listType: "BULLET_LIST",
      listId: decorated.paragraphs[0].bullet?.listId,
      nestingLevel: 0,
    });
    expect(body.paragraphs[0].bullet).toEqual(decorated.paragraphs[0].bullet);
  });

  it("keeps stored values the model reads under a shared name", () => {
    const base = toBody([
      { runs: [{ text: "Uno" }] },
      { runs: [{ text: "Dos" }] },
    ]);
    const stored = univerBody.parse({
      ...base,
      paragraphs: [
        { ...base.paragraphs[0], paragraphStyle: { namedStyleType: 1 } },
        { ...base.paragraphs[1], paragraphStyle: { horizontalAlign: 5 } },
      ],
    });

    expect(toBody(sent(toContent(stored)), stored)).toEqual(stored);
  });
});

describe("documentContent", () => {
  it("allows tabs and non-BMP characters in a formatted line", () => {
    const run = { text: "Área\t𝑚²", font: "Noto Sans" };
    expect(
      documentContent.safeParse({
        title: "Ficha",
        paragraphs: [{ runs: [run] }],
      }).success,
    ).toBe(true);
  });
  it.each([
    ["a lone surrogate", { runs: [{ text: "\ud800" }] }],
    ["a control in text", { runs: [{ text: "a\u0085b" }] }],
    ["a control in a font", { runs: [{ text: "a", font: "a\tb" }] }],
    ["a CSS delimiter in a font", { runs: [{ text: "a", font: "Arial;" }] }],
    ["a run that spans lines", { runs: [{ text: "a\nb" }] }],
    ["an SDK field", { runs: [], paragraphStyle: { namedStyleType: 4 } }],
    ["a color that is not a color", { runs: [{ text: "a", color: "red;" }] }],
  ])("refuses %s", (_, paragraph) => {
    expect(
      documentContent.safeParse({ title: "Plazo", paragraphs: [paragraph] })
        .success,
    ).toBe(false);
  });
});
