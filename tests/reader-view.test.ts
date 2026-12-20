import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Reader } from "../src/app/chat/reader";
import { tabOf } from "../src/app/chat/documents";
import { workspaceOf } from "../src/workspace/workspace";
import type { WorkspaceDocument } from "../src/workspace/model";
import type { DocumentContext } from "../src/app/chat/documents";
import { awarded, bob, ficha, kai, thread } from "./workspace-fixture";
import { bodyFromText } from "../src/shared/univer";

const previous: WorkspaceDocument = {
  id: "previous",
  title: "Licitación anterior",
  folder: "Antecedentes",
  icon: "scroll",
  meta: "1234-5-LE25",
  stage: "opportunity",
  source: true,
  view: { kind: "reader", sections: [] },
};
const sections = [
  {
    id: "amount",
    title: "Monto adjudicado",
    body: "$234.892.700",
    passages: [{ label: "Anterior.pdf · pág. 2", source: awarded }],
  },
  { id: "empty", title: "Sin texto", body: "", passages: [] },
];
const html = (document: WorkspaceDocument, pages: Record<string, string>) =>
  renderToStaticMarkup(createElement(Reader, { document, sections, pages }));

describe("the reader", () => {
  it("shows the title, what the document is and that it is read-only", () => {
    const markup = html(previous, {});
    expect(markup).toContain("<h1>Licitación anterior</h1>");
    expect(markup).toContain("1234-5-LE25 · Solo lectura");
    expect(html({ ...previous, source: false }, {})).not.toContain(
      "Solo lectura",
    );
  });

  it("gives each section its heading, its text and a button per Cita", () => {
    const markup = html(previous, {});
    expect(markup).toContain('id="previous/amount"');
    expect(markup).toContain("<h2>Monto adjudicado</h2>");
    expect(markup).toContain("<p>$234.892.700</p>");
    expect(markup).toMatch(/<button[^>]*>.*Anterior\.pdf.*· pág\. 2/);
    expect(markup).toContain("<h2>Sin texto</h2>");
    expect(markup).not.toContain("<p></p>");
  });
});

describe("the tab of a document", () => {
  const workspace = workspaceOf(
    kai({
      thread: thread({
        artifact: {
          title: "Minuta de la Licitación",
          document: bodyFromText("Texto"),
          documentId: "d-1",
          revision: 1,
          author: "assistant",
          createdAt: "2026-12-18T12:30:00.000Z",
        },
      }),
    }),
  );

  it("keeps the names the editors' tabs always had", () => {
    expect(tabOf(workspace, "ficha")?.title).toBe("Ficha");
    expect(tabOf(workspace, "draft")?.title).toBe("Borrador");
  });

  it("names a reader by the document's title", () => {
    expect(tabOf(workspace, "technical")?.title).toBe("Bases técnicas");
  });

  it("answers nothing for a document that does not exist", () => {
    expect(tabOf(workspace, "offer")).toBeNull();
    expect(tabOf(workspace, "missing")).toBeNull();
  });

  it("frames readers but gives Univer the entire tab", () => {
    expect(tabOf(workspace, "technical")?.framed).toBe(true);
    expect(tabOf(workspace, "draft")?.framed).toBe(false);
  });
});

describe("the two views that are no document", () => {
  const input = kai();
  const workspace = workspaceOf(input);
  const context: DocumentContext = {
    id: "c-1",
    thread: input.thread,
    offer: null,
    busy: false,
    turnPending: false,
    lock: () => {},
    refresh: async () => {},
    saveDocument: () => {},
    saveOffer: () => {},
    requestReview: () => {},
    workspace,
    visit: () => {},
    landing: null,
  };
  const render = (view: string) => {
    const tab = tabOf(workspace, view);
    if (!tab) throw new Error("Missing tab " + view);
    return { tab, markup: renderToStaticMarkup(tab.render(context)) };
  };

  it("opens the knowledge graph as Oportunidad, filling the view", () => {
    const { tab, markup } = render("knowledge");
    expect(tab.title).toBe("Oportunidad");
    expect(tab.framed).toBe(false);
    expect(markup).toContain("Grafo de conocimiento");
  });

  it("opens the Actividad of the Licitación, filling the view", () => {
    const { tab, markup } = render("history");
    expect(tab.title).toBe("Actividad");
    expect(tab.framed).toBe(false);
    expect(markup).toContain("Actividad de la Licitación");
  });

  it("names Bob's Actividad after the Oferta", () => {
    const bobs = workspaceOf(bob());
    const tab = tabOf(bobs, "history");
    if (!tab) throw new Error("Missing tab history");
    expect(
      renderToStaticMarkup(tab.render({ ...context, workspace: bobs })),
    ).toContain("Actividad de la Oferta");
  });
});

describe("where the technical review opens", () => {
  const render = (draft: boolean, tab: string) => {
    const input = kai({
      thread: thread({
        tender: {
          ...ficha(),
          status: draft ? "draft" : "published",
          technicalConversation: "c-1",
        },
      }),
    });
    const context: DocumentContext = {
      id: "c-1",
      thread: input.thread,
      offer: null,
      busy: false,
      turnPending: false,
      lock: () => {},
      refresh: async () => {},
      saveDocument: () => {},
      saveOffer: () => {},
      requestReview: () => {},
      workspace: workspaceOf(input),
      visit: () => {},
      landing: null,
    };
    const opened = tabOf(workspaceOf(input), tab);
    if (!opened) throw new Error("Missing tab " + tab);
    return renderToStaticMarkup(opened.render(context));
  };

  it("offers Revisar Bases técnicas in the Bases técnicas, not in the Ficha", () => {
    expect(render(true, "technical")).toContain("Revisar Bases técnicas");
    expect(render(true, "ficha")).not.toContain("Revisar Bases técnicas");
  });

  it("keeps a published Licitación's Bases técnicas read-only", () => {
    expect(render(false, "technical")).not.toContain("Revisar Bases técnicas");
  });
});
