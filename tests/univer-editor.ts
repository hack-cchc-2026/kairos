import { afterEach } from "vitest";
import {
  JSONX,
  LocaleType,
  TextX,
  Univer,
  UniverInstanceType,
  type DocumentDataModel,
  type IDocumentBody,
  type IDocumentData,
} from "@univerjs/presets";

const open: Univer[] = [];
afterEach(() => open.splice(0).forEach((univer) => univer.dispose()));
export function editor(body?: IDocumentBody) {
  const univer = new Univer({ locale: LocaleType.ES_ES });
  open.push(univer);
  const doc = univer.createUnit<IDocumentData, DocumentDataModel>(
    UniverInstanceType.UNIVER_DOC,
    { id: crypto.randomUUID(), documentStyle: {}, body },
  );
  return {
    edit(change: (text: TextX) => void) {
      const text = new TextX();
      change(text);
      doc.apply(JSONX.getInstance().editOp(text.serialize(), ["body"]));
    },
    body: () => structuredClone(doc.getSnapshot().body),
  };
}
export function formatted() {
  const doc = editor();
  doc.edit((text) =>
    text.insert(16, {
      dataStream: "Plazo\rHola mundo",
      paragraphs: [{ startIndex: 5, paragraphId: "para_x" }],
    }),
  );
  doc.edit((text) => {
    text.retain(5, { dataStream: "" });
    text.retain(1, {
      dataStream: "",
      paragraphs: [
        {
          startIndex: 0,
          paragraphId: "para_x",
          paragraphStyle: { namedStyleType: 4 },
        },
      ],
    });
    text.retain(4, {
      dataStream: "",
      textRuns: [{ st: 0, ed: 4, ts: { bl: 1 } }],
    });
    text.retain(1);
    text.retain(5, {
      dataStream: "",
      textRuns: [
        {
          st: 0,
          ed: 5,
          sId: "emphasis",
          ts: {
            it: 1,
            cl: { rgb: "#c00000" },
            textFill: { type: "solid", color: "#c00000" },
          },
        },
      ],
    });
    text.retain(1, {
      dataStream: "",
      paragraphs: [
        {
          startIndex: 0,
          paragraphId: "para_y",
          paragraphStyle: { horizontalAlign: 4, keepNext: 1 },
          bullet: { listType: "ORDER_LIST", listId: "abc123", nestingLevel: 0 },
        },
      ],
    });
  });
  return doc.body();
}
export function userFormatted() {
  const doc = editor();
  doc.edit((text) =>
    text.insert(50, {
      dataStream: "Alcance\rEl contratista entrega\rCada mes\rUn informe",
      paragraphs: [7, 30, 39].map((startIndex) => ({
        startIndex,
        paragraphId: "para_" + startIndex,
      })),
    }),
  );
  const list = (nestingLevel: number, indent: number, paragraphId: string) => ({
    dataStream: "",
    paragraphs: [
      {
        startIndex: 0,
        paragraphId,
        paragraphStyle: {
          indentStart: { v: indent },
          hanging: { v: 21 },
          textStyle: { fs: 11 },
        },
        bullet: { listType: "BULLET_LIST_3", listId: "lst001", nestingLevel },
      },
    ],
  });
  doc.edit((text) => {
    text.retain(7);
    text.retain(1, {
      dataStream: "",
      paragraphs: [
        {
          startIndex: 0,
          paragraphId: "para_h",
          paragraphStyle: { namedStyleType: 4 },
        },
      ],
    });
    text.retain(3);
    text.retain(11, {
      dataStream: "",
      textRuns: [
        {
          st: 0,
          ed: 11,
          ts: {
            ff: "Georgia",
            fs: 14,
            cl: { rgb: "#1f4e79" },
            bg: { rgb: "#fff2cc" },
            ul: { s: 1 },
          },
        },
      ],
    });
    text.retain(8);
    text.retain(1, {
      dataStream: "",
      paragraphs: [
        {
          startIndex: 0,
          paragraphId: "para_s",
          paragraphStyle: {
            spaceAbove: { v: 12 },
            lineSpacing: 1.5,
            spacingRule: 0,
          },
        },
      ],
    });
    text.retain(8);
    text.retain(1, list(0, 21, "para_l1"));
    text.retain(10);
    text.retain(1, list(1, 42, "para_l2"));
  });
  return doc.body();
}
