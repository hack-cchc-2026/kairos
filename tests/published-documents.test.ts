import { describe, expect, it } from "vitest";
import type { Source, Thread } from "../src/shared/contracts";
import { folders } from "../src/app/chat/tree-view";
import { openTabs, sectionsOf } from "../src/app/chat/shell";
import type { Workspace } from "../src/workspace/model";
import { workspaceOf } from "../src/workspace/workspace";
import {
  bob,
  kai,
  message,
  offer,
  sendable,
  thread,
} from "./workspace-fixture";

const bases = "3d1f6a52-1e0b-4f7e-9a51-0c6e2b8d4a10";
const annexes = "8a2e7c41-5b3d-4e9f-8c10-2f4d6b8a1c32";
const company = "c41e9b07-2a6d-4f13-b8e5-6d0a3f9c7e21";

type File = Thread["files"][number];
const file = (
  originalId: string | null,
  name: string,
  publishedTitle?: string | null,
): File => ({
  name,
  messageId: "m1",
  conversationId: "offer-chat",
  originalId,
  publishedTitle,
});
const cite = (attachmentId: string, name: string, page: number): Source => ({
  attachmentId,
  name,
  page,
  quote: "Plazo de ejecución de 90 días corridos.",
});

const published = [
  file(bases, "bases-administrativas.pdf", "Bases administrativas"),
  file(annexes, "anexos.docx", "Anexos de la licitación"),
];
const uploads = Array.from({ length: 17 }, (_, index) =>
  file(
    "0000000" + index + "-1e0b-4f7e-9a51-0c6e2b8d4a10",
    "certificado-" + index + ".pdf",
  ),
);
const reply = message("m2", "assistant", 2, [
  cite(bases, "bases-administrativas.pdf", 4),
  cite(bases, "bases-administrativas.pdf", 2),
  cite(company, "experiencia.pdf", 1),
]);

const workspaceWith = (
  files: File[],
  overrides: Parameters<typeof bob>[0] = {},
) =>
  workspaceOf(
    bob({
      thread: thread({ tender: null, files, messages: [reply] }),
      ...overrides,
    }),
  );
const documentOf = (workspace: Workspace, id: string) =>
  workspace.documents.find((document) => document.id === id);
const folderNames = (workspace: Workspace) =>
  folders(workspace.documents).map(({ name, documents }) => [
    name,
    documents.map(({ title }) => title),
  ]);

describe("the published documents of Bob's Oferta", () => {
  it("files every published original above Mi oferta, by its published title", () => {
    const workspace = workspaceWith([
      ...uploads,
      ...published,
      file(company, "experiencia.pdf"),
    ]);
    const tree = folderNames(workspace);

    expect(tree.map(([name]) => name)).toEqual([
      "Licitación",
      "Documentos publicados",
      "Mi oferta",
    ]);
    expect(tree[1]).toEqual([
      "Documentos publicados",
      ["Bases administrativas", "Anexos de la licitación"],
    ]);
    expect(tree[2][1]).toHaveLength(1 + uploads.length + 1);
    expect(tree[2][1]).not.toContain("Bases administrativas");
    expect(tree[2][1]).not.toContain("bases-administrativas.pdf");
  });

  it("opens the original bases as PDF and offers every editable copy exactly once", () => {
    const workspace = workspaceWith([
      { ...published[0], publishedSection: "bases" },
      { ...published[1], publishedSection: "annexes" },
    ]);
    expect(openTabs(workspace.documents).selected).toBe("tender-bases");
    expect(documentOf(workspace, "tender-bases")?.view).toMatchObject({
      kind: "published-pdf",
      original: { attachmentId: bases },
    });
    expect(documentOf(workspace, "tender-annexes")).toBeUndefined();
    expect(
      workspace.documents.filter((d) => d.view.kind === "published"),
    ).toHaveLength(2);
    expect(documentOf(workspace, "offer")?.view.kind).toBe("offer");
  });

  it("keeps the attachment's place and every cited page of a published PDF", () => {
    const workspace = workspaceWith(published);
    const document = documentOf(workspace, "attachment:" + bases);

    expect(document).toMatchObject({
      title: "Bases administrativas",
      folder: "Documentos publicados",
      meta: "Copia de trabajo de bases-administrativas.pdf",
      source: false,
      view: {
        kind: "published",
        pdf: true,
        original: { conversationId: "offer-chat", attachmentId: bases },
      },
    });
    expect(
      document &&
        sectionsOf(document).map(({ id, title, passages }) => [
          id,
          title,
          passages.map(({ label }) => label),
        ]),
    ).toEqual([
      ["page-2", "Página 2", ["bases-administrativas.pdf · pág. 2"]],
      ["page-4", "Página 4", ["bases-administrativas.pdf · pág. 4"]],
    ]);
    expect(
      workspace.entries.find(({ id }) => id === "message:m2")?.places,
    ).toEqual([
      { document: "attachment:" + bases, section: "page-4" },
      { document: "attachment:" + bases, section: "page-2" },
    ]);
  });

  it("keeps an uncited Word original reachable", () => {
    const document = documentOf(
      workspaceWith(published),
      "attachment:" + annexes,
    );

    expect(document).toMatchObject({
      title: "Anexos de la licitación",
      view: {
        kind: "published",
        pdf: false,
        original: { conversationId: "offer-chat", attachmentId: annexes },
        sections: [],
      },
    });
  });

  it("files an unnamed or unretained file as the company's own", () => {
    const workspace = workspaceWith([
      file(bases, "bases-administrativas.pdf", "   "),
      file(annexes, "anexos.pdf", null),
      file(null, "sin-original.pdf", "Bases técnicas"),
    ]);

    expect(folderNames(workspace).map(([name]) => name)).not.toContain(
      "Documentos publicados",
    );
    expect(documentOf(workspace, "attachment:" + bases)).toMatchObject({
      title: "bases-administrativas.pdf",
      folder: "Mi oferta",
      view: { kind: "original" },
    });
  });

  it("lists a file published twice once", () => {
    const workspace = workspaceWith([...published, published[0]]);

    expect(folderNames(workspace)[1]).toEqual([
      "Documentos publicados",
      ["Bases administrativas", "Anexos de la licitación"],
    ]);
  });

  it("makes the working copies read-only once the Oferta is sent", () => {
    const workspace = workspaceWith(published, {
      offer: offer(sendable(), {
        status: "submitted",
        submittedAt: "2026-12-19T15:00:00.000Z",
      }),
    });

    expect(
      workspace.documents
        .filter(({ folder }) => folder === "Documentos publicados")
        .map(({ source }) => source),
    ).toEqual([true, true]);
  });

  it("leaves KAI's documents as they were", () => {
    const workspace = workspaceOf(
      kai({
        thread: thread({
          messages: [reply],
          files: published,
        }),
      }),
    );

    expect(folderNames(workspace).map(([name]) => name)).not.toContain(
      "Documentos publicados",
    );
    expect(
      workspace.documents.some(({ view }) => view.kind === "published"),
    ).toBe(false);
    expect(documentOf(workspace, "attachment:" + bases)).toMatchObject({
      title: "bases-administrativas.pdf",
      view: { kind: "original" },
    });
  });
});
