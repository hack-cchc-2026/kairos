import { describe, expect, it } from "vitest";
import { tabOf } from "../src/app/chat/documents";
import { workspaceOf } from "../src/workspace/workspace";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  convert,
  correct,
  reviewView,
  startWork,
} from "../src/tenders/repurchase";
import {
  ReviewArea,
  missingText,
  patch,
  RecoveredFile,
  filePages,
  filePatch,
} from "../src/app/chat/repurchase";
import { ficha, guided, kai, message, thread } from "./workspace-fixture";

const blocks = convert(
  startWork(),
  [
    { id: "a", name: "Bases anteriores.pdf", pages: ["Alcance anterior"] },
    {
      id: "b",
      name: "Anexo anterior.docx",
      pages: ["Plazo anterior", "Garantía anterior\nMulta anterior"],
    },
  ],
  [],
).blocks;

const recovered = (status: "draft" | "published" = "draft") =>
  workspaceOf(
    kai({
      thread: thread({ tender: ficha({ status, review: guided({ blocks }) }) }),
    }),
  ).documents.filter(({ view }) => view.kind === "recovered");

describe("recovered files", () => {
  it("files one editable entry per recovered file with its pages", () => {
    expect(
      recovered().map(({ id, title, folder, source, meta, view }) => [
        id,
        title,
        folder,
        source,
        meta,
        view.kind === "recovered" &&
          view.sections.map(({ id, body }) => [id, body]),
      ]),
    ).toEqual([
      [
        "recovered:a",
        "Bases anteriores.pdf",
        "Antecedentes",
        false,
        "1 página",
        [["page-1", "Alcance anterior"]],
      ],
      [
        "recovered:b",
        "Anexo anterior.docx",
        "Antecedentes",
        false,
        "2 páginas",
        [
          ["page-1", "Plazo anterior"],
          ["page-2", "Garantía anterior\nMulta anterior"],
        ],
      ],
    ]);
  });

  it("leaves a published Licitación as it was", () => {
    expect(recovered("published")).toEqual([]);
  });

  it("names the editor apart from the authentic PDF it was recovered from", () => {
    const copy = (localId: string, name: string) => ({
      name,
      messageId: "m1",
      conversationId: "c-kai",
      originalId: null,
      pdfSource: {
        attachmentId: "earlier-" + localId,
        conversationId: "earlier-chat",
        localId,
      },
    });
    const files = [
      copy("a", "Bases anteriores.pdf"),
      {
        name: "Anexo anterior.docx",
        messageId: "m1",
        conversationId: "c-kai",
        originalId: null,
      },
    ];
    const titles = workspaceOf(
      kai({
        thread: thread({
          files,
          tender: ficha({ review: guided({ blocks }) }),
        }),
      }),
    ).documents.flatMap(({ id, title, view }) =>
      id.endsWith(":a") || id.endsWith(":b") ? [[id, title, view.kind]] : [],
    );

    expect(titles).toEqual([
      ["attachment:a", "Bases anteriores.pdf", "original"],
      ["recovered:a", "Editar Bases anteriores.pdf", "recovered"],
      ["recovered:b", "Anexo anterior.docx", "recovered"],
    ]);
  });

  it("keeps the file's name on an editor whose cited PDF has no authentic source", () => {
    const cited = {
      attachmentId: "a",
      page: 1,
      quote: "Alcance anterior",
      name: "Bases anteriores.pdf",
    };
    const textOnly = {
      name: "Bases anteriores.pdf",
      messageId: "m1",
      conversationId: "c-kai",
      originalId: null,
    };
    const documents = workspaceOf(
      kai({
        thread: thread({
          files: [textOnly],
          messages: [message("m1", "assistant", 1, [cited])],
          tender: ficha({
            review: guided({ blocks }),
            pages: { "a:1": "Alcance anterior" },
          }),
        }),
      }),
    ).documents;

    expect(
      documents.flatMap(({ id, title, view }) =>
        id.endsWith(":a") ? [[id, title, view.kind]] : [],
      ),
    ).toEqual([
      ["attachment:a", "Bases anteriores.pdf", "original"],
      ["recovered:a", "Bases anteriores.pdf", "recovered"],
    ]);
  });
});

describe("editing a recovered file", () => {
  const review = guided({ blocks });

  it("groups only the chosen file's lines by page, keeping their indices", () => {
    expect(
      filePages(review, "b").map(({ page, lines }) => [
        page,
        lines.map(({ index }) => index),
      ]),
    ).toEqual([
      [1, [1]],
      [2, [2, 3]],
    ]);
  });

  it("mounts the fields of one page of the file at a time", () => {
    const markup = renderToStaticMarkup(
      createElement(RecoveredFile, {
        id: "c-kai",
        ficha: ficha({ review }),
        attachmentId: "b",
        refresh: async () => {},
        lock: () => {},
      }),
    );

    expect(markup).toContain('name="line-1" value="Plazo anterior"');
    expect(markup).not.toContain('name="line-0"');
    expect(markup).not.toContain('name="line-2"');
    expect(markup).toContain("Página 2");
  });

  it("saves an edit on the second file without touching other files or the answers", () => {
    const form = new FormData();
    form.set("line-2", "Garantía nueva");
    form.set("line-3", "Multa anterior");

    const edit = filePatch(form, review);
    expect(edit).toEqual({
      revision: review.revision,
      answers: {},
      edits: [{ index: 2, current: "Garantía nueva" }],
    });

    const saved = correct(review, edit, "2026-12-19");
    if (!saved) throw new Error("Expected the edit to apply");
    const after = reviewView(saved, "2026-12-19");

    expect(after.blocks.map((block) => block.current)).toEqual([
      "Alcance anterior",
      "Plazo anterior",
      "Garantía nueva",
      "Multa anterior",
    ]);
    expect(after.answers).toEqual(review.answers);
  });
});

it("opens administrative, technical and lettered annexes at their original pages", () => {
  const pages = [
    "Portada",
    "2\nA. BASES ADMINISTRATIVAS",
    "Según el Anexo N°3",
    "B. BASES TECNICAS",
    "ANEXO Nº3 “Oferta económica”",
    "Total",
    "7\nANEXO N°3-A",
  ];
  const review = reviewView(
    convert(startWork(), [{ id: "one", name: "Bases.pdf", pages }], []),
    "2026-12-20",
  );
  const docs = workspaceOf(
    kai({ thread: thread({ tender: ficha({ review }) }) }),
  ).documents;
  expect(
    docs.flatMap(({ title, view }) =>
      view.kind === "recovered"
        ? [[title, view.sections.map((s) => s.id)]]
        : [],
    ),
  ).toEqual([
    ["Bases.pdf", pages.map((_, i) => "page-" + (i + 1))],
    ["Bases administrativas", ["page-2", "page-3"]],
    ["Bases técnicas", ["page-4"]],
    ["Anexo 3", ["page-5", "page-6"]],
    ["Anexo 3-A", ["page-7"]],
  ]);

  const copied = workspaceOf(
    kai({
      thread: thread({
        tender: ficha({ review }),
        files: [
          {
            name: "Bases.pdf",
            messageId: "m1",
            conversationId: "c-kai",
            originalId: null,
            pdfSource: {
              attachmentId: "earlier",
              conversationId: "earlier-chat",
              localId: "one",
            },
          },
        ],
      }),
    }),
  ).documents;
  expect(
    copied.flatMap(({ title, view }) =>
      view.kind === "recovered" ? [title] : [],
    ),
  ).toEqual([
    "Editar Bases.pdf",
    "Bases administrativas",
    "Bases técnicas",
    "Anexo 3",
    "Anexo 3-A",
  ]);
});

it("keeps a long archive out of the interview form and preserves its unseen text on save", () => {
  const pages = Array.from(
    { length: 193 },
    (_, i) => "Contenido de la página " + (i + 1),
  );
  const review = reviewView(
    convert(startWork(), [{ id: "a", name: "Expediente.pdf", pages }], []),
    "2026-12-20",
  );
  const markup = renderToStaticMarkup(
    createElement(ReviewArea, {
      id: "c-kai",
      ficha: ficha({ review }),
      refresh: async () => {},
      lock: () => {},
    }),
  );
  expect(markup).not.toContain('name="line-192"');
  const form = new FormData();
  form.set("objective", "Objetivo");
  expect(patch(form, review, []).edits).toEqual([]);
});

it("opens a lettered annex directly on its own page from the tree", () => {
  const pages = [
    "A. BASES ADMINISTRATIVAS",
    "ANEXO Nº3",
    "3\nANEXO Nº3-A\nPrecio de arriendo",
  ];
  const review = reviewView(
    convert(startWork(), [{ id: "one", name: "Bases.pdf", pages }], []),
    "2026-12-20",
  );
  const input = kai({ thread: thread({ tender: ficha({ review }) }) });
  const workspace = workspaceOf(input);
  const annex = workspace.documents.find((d) => d.title === "Anexo 3-A");
  if (!annex) throw new Error("Missing annex");
  const tab = tabOf(workspace, annex.id);
  if (!tab) throw new Error("Missing tab");
  const markup = renderToStaticMarkup(
    tab.render({
      id: "chat",
      thread: input.thread,
      offer: null,
      busy: false,
      turnPending: false,
      saveDocument: () => {},
      lock: () => {},
      refresh: async () => {},
      saveOffer: () => {},
      requestReview: () => {},
      workspace,
      visit: () => {},
      landing: null,
    }),
  );
  expect(markup).toContain('value="Precio de arriendo"');
  expect(markup).not.toContain("Página 2");
  expect(markup).toContain("Página 3");
});

it("requires a value for each visible text field and ignores offscreen pages", () => {
  const review = guided({ blocks });
  const form = new FormData();
  for (const [i, block] of review.blocks.entries())
    form.set("line-" + i, block.current);
  expect(missingText(form, review)).toBe(false);
  form.set("line-2", " ");
  expect(missingText(form, review)).toBe(true);
  form.delete("line-2");
  expect(missingText(form, review)).toBe(true);
  const large = guided({
    blocks: Array.from({ length: 150 }, () => blocks[0]),
  });
  expect(missingText(new FormData(), large)).toBe(false);
});

const archivePage = (heading: string, index: number) =>
  [
    "EDA / 1111-22-LR25 • ANTECEDENTE HISTÓRICO",
    "Bases visadas. Página " + (index + 1) + " del original",
    "Servicio anterior.pdf",
    String(index + 1),
    heading,
  ].join("\n");

it.each(["archive", "saved draft"])(
  "finds the bases and annexes in %s pages while leaving body references in place",
  (format) => {
    const pages = [
      "A. BASES ADMINISTRATIVAS",
      "El oferente debe completar\nANEXO N°6",
      "B. BASES TECNICAS",
      "ANEXO Nº3-A\nNombre del oferente",
    ];
    const source =
      format === "archive"
        ? pages.map(archivePage)
        : pages.map(() => "Servicio anterior");
    const work = convert(
      startWork(),
      [{ id: "one", name: "Archivo.pdf", pages: source }],
      [],
    );
    if (format === "saved draft") {
      work.blocks.forEach((block, index) => {
        block.current = pages[index] + "\nServicio anterior";
      });
    }
    const review = reviewView(work, "2026-12-20");
    const { documents } = workspaceOf(
      kai({ thread: thread({ tender: ficha({ review }) }) }),
    );
    expect(
      documents.flatMap(({ title, view }) =>
        view.kind === "recovered"
          ? [[title, view.sections.map((s) => s.id)]]
          : [],
      ),
    ).toEqual([
      ["Archivo.pdf", ["page-1", "page-2", "page-3", "page-4"]],
      ["Bases administrativas", ["page-1", "page-2"]],
      ["Bases técnicas", ["page-3"]],
      ["Anexo 3-A", ["page-4"]],
    ]);
  },
);
