import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tabOf, type DocumentContext } from "../src/app/chat/documents";
import type { Thread } from "../src/shared/contracts";
import type { Landing } from "../src/app/chat/shell";
import { workspaceOf } from "../src/workspace/workspace";
import {
  attachmentId,
  awarded,
  disposal,
  kai,
  message,
  thread,
} from "./workspace-fixture";

const id = "attachment:" + attachmentId;
const original = "/api/conversations/chat/originals/" + attachmentId;

function render(
  files: Thread["files"],
  landing: Landing | null = null,
  messages = thread().messages,
) {
  const input = kai({ thread: thread({ files, messages }) });
  const workspace = workspaceOf(input);
  const tab = tabOf(workspace, id);
  if (!tab) throw new Error("Missing tab " + id);
  const context: DocumentContext = {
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
    landing,
  };
  return { tab, markup: renderToStaticMarkup(tab.render(context)) };
}

const kept = (name: string) => [
  { name, messageId: "m1", conversationId: "chat", originalId: attachmentId },
];
const textOnly = [
  {
    name: "Anterior.pdf",
    messageId: "m1",
    conversationId: "chat",
    originalId: null,
  },
];

describe("an uploaded PDF whose original was kept", () => {
  it("fills its tab with the original alone, edge to edge, at its cited page", () => {
    const { tab, markup } = render(kept("Anterior.pdf"));

    expect(tab.title).toBe("Anterior.pdf");
    expect(tab.framed).toBe(false);
    expect(markup).toMatch(/^<iframe[^>]*><\/iframe>$/);
    expect(markup).toMatch(/<iframe[^>]*title="PDF original: Anterior\.pdf"/);
    expect(markup).toContain(
      `src="${original}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).toContain(`id="${id}/page-2"`);
  });

  it("reaches the original by the attachment's id, never by the file's name", () => {
    const { markup } = render(kept("Nombre nuevo.pdf"));

    expect(markup).toContain(
      `src="${original}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).not.toContain("Nombre nuevo");
  });
});

describe("a link to a page of the original", () => {
  const twoPages = [message("m1", "assistant", 1, [awarded, disposal])];
  const to = (document: string, section: string, count = 1): Landing => ({
    place: { document, section },
    count,
  });

  it("opens the page the link asks for and anchors it there", () => {
    const { markup } = render(kept("Anterior.pdf"), to(id, "page-3"), twoPages);

    expect(markup).toContain(
      `src="${original}/view#page=3&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).toContain(`id="${id}/page-3"`);
  });

  it("opens the first cited page when the link was for another document or no cited page", () => {
    for (const landing of [to("ficha", "page-3"), to(id, "page-9"), null])
      expect(render(kept("Anterior.pdf"), landing, twoPages).markup).toContain(
        `src="${original}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
      );
  });
});

describe("a PDF copied from an earlier chat", () => {
  const copied = [
    {
      name: "Anterior.pdf",
      messageId: "m1",
      conversationId: "chat",
      originalId: null,
      pdfSource: {
        attachmentId: "earlier-upload",
        conversationId: "earlier-chat",
        localId: attachmentId,
      },
    },
  ];
  const earlier = "/api/conversations/earlier-chat/originals/earlier-upload";

  it("fills its tab with the earlier upload alone at the copy's cited page", () => {
    const { tab, markup } = render(copied);

    expect(tab.framed).toBe(false);
    expect(markup).toMatch(/^<iframe[^>]*><\/iframe>$/);
    expect(markup).toContain(
      `src="${earlier}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).toContain(`id="${id}/page-2"`);
  });
});

describe("an uploaded PDF whose original was not kept", () => {
  it("says so plainly and shows the text of the cited pages on a framed page", () => {
    const { tab, markup } = render(textOnly);

    expect(tab.framed).toBe(true);
    expect(markup).not.toContain("<iframe");
    expect(markup).not.toContain("Descargar original");
    expect(markup).toContain(
      "El original de este PDF no se conservó, por eso solo ves el texto de las páginas citadas.",
    );
    expect(markup).toContain(`id="${id}/page-2"`);
    expect(markup).toContain("Monto adjudicado: $234.892.700");
  });
});
