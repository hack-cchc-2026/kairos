import { describe, expect, it } from "vitest";
import {
  closeAll,
  closeTab,
  land,
  locks,
  openTabs,
  opening,
  panes,
  reachable,
  reopen,
  selectTab,
  syncTabs,
  urgentTab,
} from "../src/app/chat/shell";
import type { View, WorkspaceDocument } from "../src/workspace/model";

const doc = (id: string, view: View): WorkspaceDocument => ({
  id,
  title: id,
  folder: "Documentos",
  icon: "text",
  meta: "",
  stage: null,
  source: false,
  view,
});
const reader = (id: string) => doc(id, { kind: "reader", sections: [] });
const ficha = doc("ficha", { kind: "ficha" });
const offer = doc("offer", { kind: "offer" });
const draft = doc("draft", { kind: "draft" });

describe("the documents that open by themselves", () => {
  it("opens the Ficha, the Oferta and the Borrador in that order", () => {
    expect(opening([draft, reader("previous"), offer, ficha])).toEqual([
      "ficha",
      "offer",
      "draft",
    ]);
    expect(opening([reader("technical"), draft])).toEqual(["draft"]);
    expect(opening([])).toEqual([]);
  });

  it("leaves every reader for the tree", () => {
    expect(
      opening([
        reader("previous"),
        doc("technical", { kind: "technical", sections: [] }),
      ]),
    ).toEqual([]);
  });
});

describe("the tab strip", () => {
  it("opens every document on load and selects the first", () => {
    expect(openTabs([reader("previous"), ficha, draft])).toEqual({
      open: ["ficha", "draft"],
      selected: "ficha",
      last: "ficha",
      seen: ["ficha", "draft"],
    });
    expect(openTabs([reader("previous")])).toEqual({
      open: [],
      selected: null,
      last: null,
      seen: [],
    });
  });

  it("opens and selects a document that appears during a turn", () => {
    const tabs = syncTabs(openTabs([ficha]), [ficha, draft]);
    expect(tabs.open).toEqual(["ficha", "draft"]);
    expect(tabs.selected).toBe("draft");
  });

  it("keeps a closed document closed when the next turn ends", () => {
    const closed = closeTab(openTabs([ficha, draft]), "draft");
    expect(syncTabs(closed, [ficha, draft])).toEqual(closed);
  });

  it("returns the same state when nothing new appears", () => {
    const tabs = selectTab(openTabs([ficha]), "previous");
    expect(syncTabs(tabs, [ficha, reader("previous")])).toBe(tabs);
  });

  it("drops the tab of a document that no longer exists", () => {
    const tabs = selectTab(openTabs([ficha]), "attachment:a");
    const synced = syncTabs(tabs, [ficha]);
    expect(synced.open).toEqual(["ficha"]);
    expect(synced.selected).toBe("ficha");
    expect(synced.last).toBe("ficha");
  });

  it("selects the last remaining tab after closing the selected one", () => {
    const tabs = selectTab(openTabs([ficha, offer, draft]), "offer");
    const closed = closeTab(tabs, "offer");
    expect(closed.open).toEqual(["ficha", "draft"]);
    expect(closed.selected).toBe("draft");
  });

  it("keeps the selection when another tab closes", () => {
    const closed = closeTab(openTabs([ficha, draft]), "draft");
    expect(closed.selected).toBe("ficha");
  });

  it("leaves no selection after closing the last tab or all of them", () => {
    expect(closeTab(openTabs([draft]), "draft").selected).toBeNull();
    expect(closeAll(openTabs([ficha, draft]))).toEqual({
      open: [],
      selected: null,
      last: "ficha",
      seen: ["ficha", "draft"],
    });
  });

  it("opens a closed document when it is selected again", () => {
    const tabs = selectTab(closeAll(openTabs([ficha, draft])), "draft");
    expect(tabs.open).toEqual(["draft"]);
    expect(tabs.selected).toBe("draft");
  });

  it("opens a reader from the tree after the open tabs", () => {
    const tabs = selectTab(openTabs([ficha, draft]), "technical");
    expect(tabs.open).toEqual(["ficha", "draft", "technical"]);
    expect(tabs.selected).toBe("technical");
  });

  it("opens and closes the knowledge graph and the history as ordinary tabs", () => {
    const opened = selectTab(
      selectTab(openTabs([draft]), "knowledge"),
      "history",
    );
    expect(opened.open).toEqual(["draft", "knowledge", "history"]);
    expect(syncTabs(opened, [draft])).toBe(opened);
    const closed = closeTab(opened, "history");
    expect(closed.selected).toBe("knowledge");
    expect(reopen(closeAll(closed), [draft]).selected).toBe("knowledge");
  });

  it("keeps the urgent tab selected when a card action creates a new document", () => {
    const open = selectTab(openTabs([ficha]), urgentTab);
    const refreshed = syncTabs(open, [ficha, draft], true);

    expect(refreshed.open).toContain("draft");
    expect(refreshed.selected).toBe(urgentTab);
    expect(reopen(closeAll(refreshed), [ficha, draft], true).selected).toBe(
      urgentTab,
    );
    expect(syncTabs(refreshed, [ficha, draft], false).open).not.toContain(
      urgentTab,
    );
  });

  it("reopens the last view, or the first document when none was closed", () => {
    const closed = closeAll(selectTab(openTabs([ficha, draft]), "draft"));
    expect(reopen(closed, [ficha, draft]).selected).toBe("draft");
    const removed = closeTab(openTabs([ficha, draft]), "ficha");
    const all = closeTab(removed, "draft");
    expect(reopen(all, [ficha, draft]).selected).toBe("draft");
    expect(reopen(openTabs([]), [])).toEqual(openTabs([]));
  });

  it("reopens a document that opens by itself before a reader", () => {
    const none = openTabs([reader("previous"), draft]);
    const closed = { ...closeAll(none), last: null };
    expect(reopen(closed, [reader("previous"), draft]).selected).toBe("draft");
    expect(reopen(closed, [reader("previous")]).selected).toBe("previous");
  });
});

describe("which panes show", () => {
  const base = { open: true, chat: null, reading: false, mobile: false };

  it("shows only the conversation, centred, when no document is open", () => {
    for (const mobile of [false, true])
      expect(panes({ ...base, open: false, mobile })).toEqual({
        chat: true,
        main: false,
        split: false,
        chatOnly: true,
      });
  });

  it("splits document and conversation on a wide screen by default", () => {
    expect(panes(base)).toEqual({
      chat: true,
      main: true,
      split: true,
      chatOnly: false,
    });
  });

  it("starts a phone on the document and shows one pane at a time", () => {
    expect(panes({ ...base, mobile: true })).toMatchObject({
      chat: false,
      main: true,
      split: false,
    });
    expect(panes({ ...base, mobile: true, chat: true })).toMatchObject({
      chat: true,
      main: false,
      split: false,
    });
  });

  it("hides the conversation when the person hides it or reads", () => {
    expect(panes({ ...base, chat: false })).toMatchObject({
      chat: false,
      main: true,
    });
    expect(panes({ ...base, reading: true, chat: true })).toMatchObject({
      chat: false,
      main: true,
      split: false,
    });
  });
});

describe("what a pending reply or unsaved text locks", () => {
  it("leaves everything available when idle and hydrated", () => {
    expect(locks({ pending: false, dirty: false, hydrated: true })).toEqual({
      composer: false,
      navigation: false,
      tabs: false,
    });
  });

  it("locks the composer until the page hydrates", () => {
    expect(
      locks({ pending: false, dirty: false, hydrated: false }),
    ).toMatchObject({ composer: true, navigation: false, tabs: false });
  });

  it("locks composer, navigation and other tabs while a reply is pending or a part is unsaved", () => {
    const all = { composer: true, navigation: true, tabs: true };
    expect(locks({ pending: true, dirty: false, hydrated: true })).toEqual(all);
    expect(locks({ pending: false, dirty: true, hydrated: true })).toEqual(all);
  });

  it("holds the person on the tab they are on, whatever leads elsewhere", () => {
    const tabs = selectTab(openTabs([ficha]), "knowledge");

    expect(reachable(tabs, true, "ficha")).toBe(false);
    expect(reachable(tabs, true, "knowledge")).toBe(true);
    expect(reachable(tabs, false, "ficha")).toBe(true);
  });
});

describe("the place a link opens", () => {
  it("counts each link, so a second link to the same page is a new request", () => {
    const place = { document: "attachment:a-1", section: "page-3" };
    const first = land(null, place);

    expect(first).toEqual({ place, count: 1 });
    expect(land(first, place)).toEqual({ place, count: 2 });
    expect(land(first, { document: "ficha" })).toEqual({
      place: { document: "ficha" },
      count: 2,
    });
  });
});
