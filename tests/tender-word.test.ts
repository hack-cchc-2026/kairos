import { unzipSync } from "fflate";
import mammoth from "mammoth";
import { describe, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { referralWording } from "../src/tenders/referrals";
import type { AnnexField } from "../src/tenders/schema";
import { basesToWord } from "../src/tenders/word";

const read = async (bytes: Uint8Array) => {
  const buffer = Buffer.from(bytes);
  const [text, html] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);

  return { text: text.value, html: html.value };
};

const positions = (text: string, parts: string[]) =>
  parts.map((part) => text.indexOf(part));

const xmlParts = (bytes: Uint8Array) =>
  Object.fromEntries(
    Object.entries(unzipSync(bytes)).flatMap(([name, part]) =>
      /\.(?:xml|rels)$/.test(name)
        ? [[name, new TextDecoder("utf-8", { fatal: true }).decode(part)]]
        : [],
    ),
  );

const xmlChars = /^[\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]*$/u;

const isXmlText = (xml: string) =>
  xmlChars.test(
    xml.replace(/&#(x[\da-fA-F]+|\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code.replace(/^x/, "0x"))),
    ),
  );

const written = (change: (value: string) => string) => {
  const { general, bases, annexes } = demoTender;
  const [guarantee] = bases.administrative;
  const labelled = (field: AnnexField): AnnexField =>
    field.type === "table"
      ? {
          ...field,
          label: change(field.label),
          columns: field.columns.map((column) => ({
            ...column,
            label: change(column.label),
          })),
        }
      : { ...field, label: change(field.label) };

  return {
    ...demoTender,
    general: {
      ...general,
      name: change(general.name),
      buyer: {
        ...general.buyer,
        name: change(general.buyer.name),
        unit: change(general.buyer.unit),
      },
    },
    bases: {
      administrative: [
        {
          ...guarantee,
          title: change(guarantee.title),
          text: change(guarantee.text),
        },
        {
          ...guarantee,
          id: "multas",
          title: "Multas",
          text: {
            pending: {
              role: "legal" as const,
              reason: change("Fijar el tope de las multas."),
            },
          },
        },
      ],
      technical: bases.technical,
    },
    annexes: annexes.map((annex) => ({
      ...annex,
      title: change(annex.title),
      fields: annex.fields.map(labelled),
    })),
  };
};

describe("exporting the Bases and Anexos to Word", () => {
  it("writes every clause under its Bases heading, administrative first", async () => {
    const { text, html } = await read(await basesToWord(demoTender));
    const clauses = [
      ...demoTender.bases.administrative,
      ...demoTender.bases.technical,
    ];
    const order = positions(text, [
      demoTender.general.name,
      "Bases administrativas",
      ...clauses.flatMap((clause) => [clause.title, clause.text]),
      "Anexos",
    ]);

    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain("<h1>Bases administrativas</h1>");
    expect(html).toContain("<h1>Bases técnicas</h1>");
    expect(html).toContain("<h2>Garantía de fiel cumplimiento</h2>");
  });

  it("writes each Anexo as a form numbered as the Requisitos cite it", async () => {
    const { text, html } = await read(await basesToWord(demoTender));

    expect(html).toContain(
      "<h2>Anexo 3: Plazo de inicio y aceptación de las bases</h2>",
    );
    expect(text).toContain("Razón social (obligatorio)");
    expect(text).toContain("Teléfono");
    expect(text).not.toContain("Teléfono (obligatorio)");
    expect(html.match(/<table>/g)?.length).toBe(4);
    demoTender.annexes.forEach((annex) => {
      annex.fields.forEach((field) => {
        expect(text).toContain(field.label);

        if (field.type === "table")
          field.columns.forEach((column) => {
            expect(text).toContain(column.label);
          });
      });
    });
  });

  it("numbers each Anexo by its id whatever the order of the list", async () => {
    const [identification, experience, start] = demoTender.annexes;
    const extra = {
      id: "ubicaciones",
      title: "Ubicación de las quebradas",
      fields: [
        {
          id: "quebrada",
          label: "Quebrada",
          type: "text" as const,
          required: true,
        },
      ],
    };
    const { text, html } = await read(
      await basesToWord({
        ...demoTender,
        annexes: [start, extra, experience, identification],
      }),
    );
    const headings = [
      "Anexo 1: Identificación del oferente",
      "Anexo 2: Experiencia y maquinaria del oferente",
      "Anexo 3: Plazo de inicio y aceptación de las bases",
      "Anexo 4: Ubicación de las quebradas",
    ];
    const order = positions(text, headings);

    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain(
      "<h2>Anexo 3: Plazo de inicio y aceptación de las bases</h2>",
    );
  });

  it("numbers an Anexo whose id passes the safe integers as one without a number", async () => {
    const { html } = await read(
      await basesToWord({
        ...demoTender,
        annexes: [
          ...demoTender.annexes,
          {
            id: `anexo-${"9".repeat(20)}`,
            title: "Ubicación de las quebradas",
            fields: [
              {
                id: "quebrada",
                label: "Quebrada",
                type: "text" as const,
                required: true,
              },
            ],
          },
        ],
      }),
    );

    expect(html).toContain("<h2>Anexo 4: Ubicación de las quebradas</h2>");
  });

  it("writes a pending clause as its Pendiente", async () => {
    const [guarantee, fines] = demoTender.bases.administrative;
    const tender = {
      ...demoTender,
      bases: {
        ...demoTender.bases,
        administrative: [
          {
            ...guarantee,
            text: {
              pending: { role: "legal" as const, reason: "Fijar el monto." },
            },
          },
          fines,
        ],
      },
    };
    const { text } = await read(await basesToWord(tender));

    expect(text).toContain("Pendiente de Legal: Fijar el monto.");
  });

  it("titles a tender whose name is still pending with its Pendiente", async () => {
    const exported = await basesToWord({
      ...demoTender,
      general: {
        ...demoTender.general,
        name: {
          pending: { role: "requester" as const, reason: "Falta en la Ficha." },
        },
      },
    });
    const { html } = await read(exported);

    expect(html).toContain("Pendiente de Requirente: Falta en la Ficha.");
    expect(xmlParts(exported)["docProps/core.xml"]).toContain(
      "<dc:title>Pendiente de Requirente: Falta en la Ficha.</dc:title>",
    );
  });

  it("writes a clause that refers to the Partidas in the wording derived from them, not the text it stores", async () => {
    const [scope, disposal] = demoTender.bases.technical;
    const stored = "Cada Partida mide 120 metros lineales.";
    const tender = {
      ...demoTender,
      bases: {
        ...demoTender.bases,
        technical: [
          scope,
          {
            ...disposal,
            title: "Partidas del servicio",
            text: stored,
            refersTo: "items" as const,
          },
        ],
      },
    };
    const { text, html } = await read(await basesToWord(tender));

    expect(html).toContain(`<h2>${referralWording.items.title}</h2>`);
    expect(text).toContain(referralWording.items.text);
    expect(text).not.toContain(stored);
    expect(text).not.toContain("Partidas del servicio");
  });

  it("keeps the line breaks of a clause as paragraphs", async () => {
    const [guarantee, fines] = demoTender.bases.administrative;
    const tender = {
      ...demoTender,
      bases: {
        ...demoTender.bases,
        administrative: [
          { ...guarantee, text: "Primer párrafo.\nSegundo párrafo." },
          fines,
        ],
      },
    };
    const { html } = await read(await basesToWord(tender));

    expect(html).toContain("<p>Primer párrafo.</p><p>Segundo párrafo.</p>");
  });

  it("leaves out every character XML 1.0 forbids, metadata included", async () => {
    const forbidden = "\uDC00\u0001\uFFFE\u000B\uFFFF\u001F\uD800\u0008";
    const exported = await basesToWord(
      written((value) => value.slice(0, 1) + forbidden + value.slice(1)),
    );
    const parts = xmlParts(exported);

    expect(Object.keys(parts)).toEqual(
      expect.arrayContaining(["word/document.xml", "docProps/core.xml"]),
    );
    expect(
      Object.entries(parts).flatMap(([name, xml]) =>
        isXmlText(xml) ? [] : [name],
      ),
    ).toEqual([]);
    expect(parts["docProps/core.xml"]).toContain(
      `<dc:title>${demoTender.general.name}</dc:title>`,
    );
    expect(parts["docProps/core.xml"]).toContain(
      `<dc:creator>${demoTender.general.buyer.name}</dc:creator>`,
    );
    expect(await read(exported)).toEqual(
      await read(await basesToWord(written((value) => value))),
    );
  });

  it("starts Anexos on a new page and retains field headings on continued tables", async () => {
    const [identity, experience, acceptance] = demoTender.annexes;
    const mixed = {
      ...experience,
      fields: [...identity.fields, ...experience.fields],
    };
    const parts = xmlParts(
      await basesToWord({ ...demoTender, annexes: [mixed, acceptance] }),
    );
    const doc = parts["word/document.xml"];
    const heading = doc
      .split("<w:p>")
      .find((part) => part.split("</w:p>")[0].includes(">Anexos</w:t>"));
    expect(heading?.split("</w:p>")[0]).toContain("<w:pageBreakBefore/>");
    const tables = doc.split("<w:tbl>").slice(1);
    expect(tables).toHaveLength(4);
    for (const table of tables) {
      const rows = table.split("</w:tbl>")[0].split("<w:tr>").slice(1);
      expect(rows[0]).toContain("<w:tblHeader/>");
      for (const row of rows) expect(row).toContain("<w:cantSplit/>");
    }
    expect(parts["word/footer1.xml"]).toContain("PAGE");
  });
});
