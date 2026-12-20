import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  HeightRule,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { z } from "zod";
import { numberedAnnexes } from "./passages";
import { referred } from "./referrals";
import {
  buyerRoles,
  pendingOf,
  text,
  type AnnexField,
  type PublicTender,
} from "./schema";

type WordTender = Pick<PublicTender, "general" | "bases" | "annexes">;
type Clause = WordTender["bases"]["technical"][number];

const forbiddenInXml =
  /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

const xmlText = (value: string) => value.replace(forbiddenInXml, "");

const headingStyle = (size: number, before: number) => ({
  run: { bold: true, size, color: "182D40" },
  paragraph: {
    keepNext: true,
    keepLines: true,
    spacing: { before, after: 80 },
  },
});

const heading = (
  text: string,
  level: "TITLE" | "HEADING_1" | "HEADING_2",
  pageBreakBefore?: boolean,
) =>
  new Paragraph({
    text: xmlText(text),
    heading: HeadingLevel[level],
    pageBreakBefore,
  });

const line = (text: string, bold?: boolean) =>
  new Paragraph({
    keepNext: bold,
    children: [new TextRun({ text: xmlText(text), bold })],
  });

const row = (texts: string[], header?: boolean) =>
  new TableRow({
    tableHeader: header,
    cantSplit: true,
    height: { rule: HeightRule.ATLEAST, value: 340 },
    children: texts.map(
      (text) =>
        new TableCell({
          shading: header ? { fill: "E7EFF5" } : undefined,
          children: [
            new Paragraph({
              keepNext: header,
              spacing: { before: 0, after: 0, line: 240 },
              children: [
                new TextRun({ text: xmlText(text), bold: header, size: 22 }),
              ],
            }),
          ],
        }),
    ),
  });

const edge = { style: BorderStyle.SINGLE, size: 5, color: "91A4B5" };

const table = (rows: TableRow[]) =>
  new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    margins: { top: 55, bottom: 55, left: 90, right: 90 },
    borders: {
      top: edge,
      bottom: edge,
      left: edge,
      right: edge,
      insideHorizontal: edge,
      insideVertical: edge,
    },
  });

const roleNames = {
  procurement: "Abastecimiento",
  requester: "Requirente",
  legal: "Legal",
  finance: "Finanzas",
  "internal-control": "Control interno",
  authority: "Autoridad",
} satisfies Record<(typeof buyerRoles)[number], string>;

const paragraphs = z.union([
  text.transform((words) => words.split(/(?:\r?\n)+/)),
  pendingOf(z.enum(buyerRoles)).transform(({ pending }) => [
    `Pendiente de ${roleNames[pending.role]}: ${pending.reason}`,
  ]),
]);

const labelOf = (field: { label: string; required: boolean }) =>
  field.required ? `${field.label} (obligatorio)` : field.label;

const clauses = (title: string, list: Clause[]) => [
  heading(title, "HEADING_1"),
  ...list.flatMap((clause) => [
    heading(clause.title, "HEADING_2"),
    ...paragraphs.parse(clause.text).map((paragraph) => line(paragraph)),
  ]),
];

function form(fields: AnnexField[]): (Paragraph | Table)[] {
  return fields.flatMap((field, index) => {
    if (field.type === "table")
      return [
        line(labelOf(field), true),
        table([
          row(field.columns.map(labelOf), true),
          row(field.columns.map(() => "")),
        ]),
      ];

    if (index > 0 && fields[index - 1].type !== "table") return [];

    const end = fields.findIndex(
      (other, at) => at > index && other.type === "table",
    );
    const run = fields
      .slice(index, end === -1 ? undefined : end)
      .map((scalar) => row([labelOf(scalar), ""]));

    return [table([row(["Campo", "Respuesta"], true), ...run])];
  });
}

export async function basesToWord(tender: WordTender): Promise<Uint8Array> {
  const { general, annexes } = tender;
  const bases = referred(tender.bases);
  const name = paragraphs.parse(general.name).join(" ");
  const word = new Document({
    title: xmlText(name),
    creator: xmlText(general.buyer.name),
    styles: {
      default: {
        document: {
          run: { font: "Times New Roman", size: 24, color: "17212B" },
          paragraph: { spacing: { line: 264, after: 100 } },
        },
        title: headingStyle(40, 0),
        heading1: headingStyle(30, 200),
        heading2: headingStyle(26, 120),
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT], size: 20 }),
                ],
              }),
            ],
          }),
        },
        children: [
          heading(name, "TITLE"),
          line(`${general.buyer.name}, ${general.buyer.unit}`),
          ...clauses("Bases administrativas", bases.administrative),
          ...clauses("Bases técnicas", bases.technical),
          heading("Anexos", "HEADING_1", true),
          ...numberedAnnexes(annexes).flatMap(({ annex, number }) => [
            heading(`Anexo ${number}: ${annex.title}`, "HEADING_2"),
            ...form(annex.fields),
          ]),
        ],
      },
    ],
  });

  return Packer.toBuffer(word);
}
