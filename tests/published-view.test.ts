import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Editor, readBody } from "../src/app/chat/editor";
import { bodyFromText } from "../src/shared/univer";
import { tabOf, type DocumentContext } from "../src/app/chat/documents";
import { workspaceOf } from "../src/workspace/workspace";
import { bob, message, offer, sendable, thread } from "./workspace-fixture";
const attachmentId = "3d1f6a52-1e0b-4f7e-9a51-0c6e2b8d4a10";
describe("the tab of a published document", () => {
  const reply = message("m2", "assistant", 2, [
    { attachmentId, name: "bases.pdf", page: 2, quote: "Plazo de 90 días." },
  ]);
  const files: DocumentContext["thread"]["files"] = [
    {
      name: "bases.pdf",
      messageId: "m1",
      conversationId: "offer-chat",
      originalId: attachmentId,
      publishedTitle: "Bases administrativas",
      publishedSection: "bases",
    },
  ];
  const context = (overrides: Partial<DocumentContext> = {}) => {
    const workspace = workspaceOf(
      bob({ thread: thread({ tender: null, files, messages: [reply] }) }),
    );
    return {
      id: "offer-chat",
      thread: thread({ tender: null, files }),
      offer: offer(),
      busy: false,
      turnPending: false,
      lock: () => {},
      refresh: async () => {},
      requestReview: () => {},
      saveDocument: () => {},
      saveOffer: () => {},
      workspace,
      visit: () => {},
      landing: null,
      ...overrides,
    } satisfies DocumentContext;
  };

  function render(id: string, overrides: Partial<DocumentContext> = {}) {
    const shown = context(overrides);
    const tab = tabOf(shown.workspace, id);
    expect(tab?.framed).toBe(false);
    return renderToStaticMarkup(createElement(() => tab?.render(shown)));
  }
  it("shows only the PDF viewer on Bases", () => {
    const html = render("tender-bases");
    expect(html).toContain('title="PDF original: Bases"');
    expect(html).toContain("/originals/" + attachmentId + "/view#page=1");
    expect(html).not.toMatch(/<form|<button|<select/);
  });
  it("goes directly to Univer for a private copy and never renders a form", () => {
    const html = render("attachment:" + attachmentId);
    expect(html).toContain("Abriendo Univer");
    expect(html).not.toMatch(/<form|<button|<select|<iframe/);
  });
  it("opens a citation in the original PDF without changing the copy", () => {
    const id = "attachment:" + attachmentId;
    const html = render(id, {
      landing: { count: 1, place: { document: id, section: "page-2" } },
    });
    expect(html).toContain("/originals/" + attachmentId + "/view#page=2");
    expect(html).not.toMatch(/<form|<button|<select/);
  });
  it("uses the original viewer for a PDF once editing closes", () => {
    const closed = offer(sendable(), {
      status: "submitted",
      submittedAt: "2026-12-19T15:00:00.000Z",
    });
    const workspace = workspaceOf(
      bob({ offer: closed, thread: thread({ tender: null, files }) }),
    );
    const html = render("attachment:" + attachmentId, {
      workspace,
      offer: closed,
    });
    expect(html).toContain("/view#page=1");
    expect(html).not.toMatch(/<button|<form|Univer/);
  });
  it("ignores a landing in another document", () => {
    const html = render("tender-bases", {
      landing: { count: 2, place: { document: "other", section: "page-2" } },
    });
    expect(html).toContain("/view#page=1");
  });
});

it("opens and serializes a long working copy without extending the chat draft limit", () => {
  const document = bodyFromText("Bases administrativas. ".repeat(4500));
  const props = {
    id: "offer-chat",
    base: {
      documentId: attachmentId,
      document,
      author: "user" as const,
      revision: 0,
      title: "Bases",
      createdAt: "2026-12-20T12:00:00Z",
    },
    turnPending: false,
    lock: () => {},
    saved: () => {},
  };
  const editor = (workingCopy: boolean) =>
    renderToStaticMarkup(createElement(Editor, { ...props, workingCopy }));
  expect(editor(true)).not.toContain("No se pudo abrir");
  expect(editor(false)).toContain("No se pudo abrir");
  const reader = { current: () => document };
  expect(readBody(reader, true)).toEqual(document);
  expect(() => readBody(reader, false)).toThrow("No se pudo guardar");
  expect(() => readBody({ current: null }, true)).toThrow("No se pudo guardar");
});
