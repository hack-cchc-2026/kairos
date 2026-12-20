import { describe, expect, it } from "vitest";
import type { Source, Thread } from "../src/shared/contracts";
import {
  pagePlace,
  pdfOriginals,
  uploadedFiles,
} from "../src/workspace/common";

const id = "5f0e8a11-7f0a-4c55-9d43-3c1c0b7c4c1e";
const cite = (page: number, quote = "Plazo de 30 días"): Source => ({
  attachmentId: id,
  page,
  quote,
  name: "Certificado.pdf",
});
const kept: Thread["files"] = [
  {
    name: "Certificado.pdf",
    messageId: "m1",
    conversationId: "supplier-chat",
    originalId: id,
  },
];
const filing = { folder: "Mis archivos", stage: null };

describe("the document of an uploaded file", () => {
  it("offers an uncited original without inventing a citation", () => {
    const outlines = uploadedFiles(
      { sources: [], texts: new Map(), files: kept },
      filing,
    );

    expect(outlines).toMatchObject([
      {
        document: {
          id: "attachment:" + id,
          title: "Certificado.pdf",
          view: {
            kind: "original",
            original: { conversationId: "supplier-chat", attachmentId: id },
            pages: [],
          },
        },
        sections: [],
      },
    ]);
    expect(pagePlace(outlines)(cite(1))).toBeNull();
  });

  it("opens a kept PDF at each cited page even without the pages' text", () => {
    const [outline] = uploadedFiles(
      { sources: [cite(4), cite(2), cite(4)], texts: new Map(), files: kept },
      filing,
    );

    expect(outline.document).toMatchObject({
      id: "attachment:" + id,
      title: "Certificado.pdf",
      folder: "Mis archivos",
      stage: null,
      source: true,
      meta: "2 páginas citadas",
    });
    expect(outline.document.view).toMatchObject({
      kind: "original",
      original: { conversationId: "supplier-chat", attachmentId: id },
    });
    expect(outline.sections.map(({ id, body }) => [id, body])).toEqual([
      ["page-2", ""],
      ["page-4", ""],
    ]);
  });

  it("files nothing for a PDF it can neither show nor read", () => {
    expect(
      uploadedFiles(
        { sources: [cite(2)], texts: new Map(), files: [] },
        filing,
      ),
    ).toEqual([]);
  });

  it("opens the earlier chat's upload of a PDF copied into this chat, under the copy's own id", () => {
    const copied: Thread["files"] = [
      {
        name: "Certificado.pdf",
        messageId: "m2",
        conversationId: "new-chat",
        originalId: null,
        pdfSource: {
          attachmentId: "earlier-upload",
          conversationId: "earlier-chat",
          localId: id,
        },
      },
    ];
    const source = {
      conversationId: "earlier-chat",
      attachmentId: "earlier-upload",
    };

    const [uncited] = uploadedFiles(
      { sources: [], texts: new Map(), files: copied },
      filing,
    );
    const cited = uploadedFiles(
      { sources: [cite(3)], texts: new Map(), files: copied },
      filing,
    );

    expect(uncited.document).toMatchObject({
      id: "attachment:" + id,
      title: "Certificado.pdf",
      view: { kind: "original", original: source, pages: [] },
    });
    expect(cited).toMatchObject([
      {
        document: {
          id: "attachment:" + id,
          view: { kind: "original", original: source },
        },
        sections: [{ id: "page-3" }],
      },
    ]);
    expect(pagePlace(cited)(cite(3))).toEqual({
      document: "attachment:" + id,
      section: "page-3",
    });
  });

  it("places a Cita at its page only while the document shows that page", () => {
    const outlines = uploadedFiles(
      { sources: [cite(2)], texts: new Map(), files: kept },
      filing,
    );
    const place = pagePlace(outlines);

    expect(place(cite(2))).toEqual({
      document: "attachment:" + id,
      section: "page-2",
    });
    expect(place(cite(5))).toBeNull();
    expect(place({ ...cite(2), attachmentId: "other" })).toBeNull();
  });
});

describe("the PDFs a Cita can open", () => {
  it("opens a kept PDF in place and a copied PDF at the upload it came from", () => {
    const file = (name: string, originalId: string | null) => ({
      name,
      messageId: "m1",
      conversationId: "new-chat",
      originalId,
    });
    const originals = pdfOriginals([
      file("Propia.pdf", "own"),
      file("Nota.txt", "note"),
      file("Sin original.pdf", null),
      {
        ...file("Copia.pdf", null),
        pdfSource: {
          attachmentId: "earlier-upload",
          conversationId: "earlier-chat",
          localId: "copy",
        },
      },
    ]);

    expect([...originals]).toEqual([
      ["own", { conversationId: "new-chat", attachmentId: "own" }],
      [
        "copy",
        { conversationId: "earlier-chat", attachmentId: "earlier-upload" },
      ],
    ]);
  });
});
