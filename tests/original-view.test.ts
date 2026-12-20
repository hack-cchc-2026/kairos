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
  it("shows the original in the document pane at its cited page", () => {
    const { tab, markup } = render(kept("Anterior.pdf"));

    expect(tab.title).toBe("Anterior.pdf");
    expect(markup).toMatch(/<iframe[^>]*title="PDF original: Anterior\.pdf"/);
    expect(markup).toContain(
      `src="${original}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).toContain(`id="${id}/page-2"`);
    expect(markup).toContain("1 página citada · Solo lectura");
  });

  it("reaches the original by the attachment's id, never by the file's name", () => {
    const { markup } = render(kept("Nombre nuevo.pdf"));

    expect(markup).toContain(
      `src="${original}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).not.toContain("Nombre nuevo");
  });

  it("offers the download and a new tab for browsers that cannot show a PDF inside the page", () => {
    const { markup } = render(kept("Anterior.pdf"));

    expect(markup).toMatch(
      new RegExp(
        `<a[^>]*download=""[^>]*href="${original}"[^>]*>Descargar original</a>`,
      ),
    );
    expect(markup).toMatch(
      new RegExp(
        `<a[^>]*href="${original}/view#page=2"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Abrir en una pestaña nueva</a>`,
      ),
    );
  });

  it("puts the viewer right under a compact title and its links, with the cited pages after it", () => {
    const { markup } = render(kept("Anterior.pdf"));
    const at = (text: string) => markup.indexOf(text);

    expect(markup).not.toContain('data-slot="separator"');
    expect(markup).toContain('class="reader original"');
    expect(at("<h1>Anterior.pdf</h1>")).toBeGreaterThan(-1);
    expect(at("<h1>")).toBeLessThan(at("Descargar original"));
    expect(at("Descargar original")).toBeLessThan(
      at("Abrir en una pestaña nueva"),
    );
    expect(at("Abrir en una pestaña nueva")).toBeLessThan(at("<iframe"));
    expect(at("<iframe")).toBeLessThan(at("Ir a la página 2"));
  });

  it("lists each cited page with a button to it and the Citas that open its text", () => {
    const { markup } = render(kept("Anterior.pdf"));

    expect(markup).toMatch(/<button[^>]*>Ir a la página 2<\/button>/);
    expect(markup).toMatch(/<button[^>]*>.*Anterior\.pdf.*· pág\. 2/);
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
    expect(markup).toMatch(/<button[^>]*>Ir a la página 2<\/button>/);
    expect(markup).toMatch(/<button[^>]*>Ir a la página 3<\/button>/);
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

  it("shows the earlier upload at the copy's cited page, with its download and new tab", () => {
    const { markup } = render(copied);

    expect(markup).toContain(
      `src="${earlier}/view#page=2&amp;navpanes=0&amp;view=FitH"`,
    );
    expect(markup).toContain(`id="${id}/page-2"`);
    expect(markup).toMatch(
      new RegExp(`<a[^>]*download=""[^>]*href="${earlier}"[^>]*>`),
    );
    expect(markup).toMatch(
      new RegExp(`<a[^>]*href="${earlier}/view#page=2"[^>]*target="_blank"`),
    );
    expect(markup).not.toContain("no se conservó");
  });
});

describe("an uploaded PDF whose original was not kept", () => {
  it("says so plainly and shows the text of the cited pages instead", () => {
    const { markup } = render(textOnly);

    expect(markup).not.toContain("<iframe");
    expect(markup).not.toContain("Descargar original");
    expect(markup).toContain(
      "El original de este PDF no se conservó, por eso solo ves el texto de las páginas citadas.",
    );
    expect(markup).toContain(`id="${id}/page-2"`);
    expect(markup).toContain("Monto adjudicado: $234.892.700");
  });
});
