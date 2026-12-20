import type {
  Place,
  Section,
  View,
  WorkspaceDocument,
} from "@/workspace/model";

// Rules of the workspace shell: which tabs open, which panes show and what a
// lock disables. A tab is a document of the Workspace, by its id, or one of
// the views below, which are no document.

export const urgentTab = "urgent-actions";
export const views = ["knowledge", "history", urgentTab] as const;

export type ViewTab = (typeof views)[number];

// The editors that open by themselves, in strip order. Every other document
// waits in the tree.
const automatic: View["kind"][] = ["published-pdf", "ficha", "offer", "draft"];

export function opening(documents: WorkspaceDocument[]) {
  return automatic.flatMap((kind) =>
    documents.flatMap((document) =>
      document.view.kind === kind ? [document.id] : [],
    ),
  );
}

export type Tabs = {
  open: string[];
  // The tab on screen, or null in chat-only mode.
  selected: string | null;
  // The view "Volver a abrir documento" brings back.
  last: string | null;
  // Documents the strip already offered. A closed one stays closed.
  seen: string[];
};

export function openTabs(documents: WorkspaceDocument[]): Tabs {
  const ids = opening(documents);
  const first = ids[0] ?? null;
  return { open: ids, selected: first, last: first, seen: ids };
}

// A tab whose document no longer exists closes.
function available(documents: WorkspaceDocument[], urgent: boolean) {
  const exists = new Set<string>([...views, ...documents.map(({ id }) => id)]);
  if (!urgent) exists.delete(urgentTab);
  return exists;
}

function prune(
  tabs: Tabs,
  documents: WorkspaceDocument[],
  urgent: boolean,
): Tabs {
  const exists = available(documents, urgent);
  if (tabs.open.every((id) => exists.has(id))) return tabs;
  const open = tabs.open.filter((id) => exists.has(id));
  const kept = (id: string | null) =>
    id !== null && exists.has(id) ? id : null;
  const selected = kept(tabs.selected) ?? open[open.length - 1] ?? null;
  return { ...tabs, open, selected, last: kept(tabs.last) ?? selected };
}

// A document that opens by itself and appears during a turn opens as a tab
// and takes the view.
export function syncTabs(
  previous: Tabs,
  documents: WorkspaceDocument[],
  urgent = false,
): Tabs {
  const tabs = prune(previous, documents, urgent);
  const seen = new Set(tabs.seen);
  const added = opening(documents).filter((id) => !seen.has(id));
  if (!added.length) return tabs;
  const selected =
    tabs.selected === urgentTab ? urgentTab : added[added.length - 1];
  return {
    open: [...tabs.open, ...added],
    selected,
    last: selected,
    seen: [...tabs.seen, ...added],
  };
}

export function selectTab(tabs: Tabs, id: string): Tabs {
  const open = tabs.open.includes(id) ? tabs.open : [...tabs.open, id];
  return { ...tabs, open, selected: id, last: id };
}

export function closeTab(tabs: Tabs, id: string): Tabs {
  const open = tabs.open.filter((tab) => tab !== id);
  const selected =
    tabs.selected === id ? (open[open.length - 1] ?? null) : tabs.selected;
  return { ...tabs, open, selected, last: selected ?? tabs.last };
}

export function closeAll(tabs: Tabs): Tabs {
  return { ...tabs, open: [], selected: null };
}

// The last view while it exists, else a document that opens by itself, else
// the first one in the tree.
export function reopen(
  tabs: Tabs,
  documents: WorkspaceDocument[],
  urgent = false,
): Tabs {
  const ids = documents.map(({ id }) => id);
  const exists = available(documents, urgent);
  const id = [tabs.last, ...opening(documents), ...ids].find(
    (candidate) => candidate !== null && exists.has(candidate),
  );
  return id ? selectTab(tabs, id) : tabs;
}

export type Panes = {
  chat: boolean;
  main: boolean;
  // Document and conversation side by side.
  split: boolean;
  // No document open: the conversation takes the whole width.
  chatOnly: boolean;
};

// `chat` is the person's toggle, null until they touch it. A wide screen
// starts with the conversation beside the document, a phone on the document.
export function panes(view: {
  open: boolean;
  chat: boolean | null;
  reading: boolean;
  mobile: boolean;
}): Panes {
  if (!view.open)
    return { chat: true, main: false, split: false, chatOnly: true };
  const chat = (view.chat ?? !view.mobile) && !view.reading;
  const main = !view.mobile || !chat;
  return { chat, main, split: chat && main, chatOnly: false };
}

// A lock holds the person on the tab they are on, whatever leads elsewhere.
export const reachable = (tabs: Tabs, locked: boolean, id: string) =>
  !locked || id === tabs.selected;

export type Landing = { place: Place; count: number };

export const land = (previous: Landing | null, place: Place): Landing => ({
  place,
  count: (previous?.count ?? 0) + 1,
});

// What a link of a view calls, or null while a lock holds the tab.
export type Open = ((place: Place) => void) | null;

// Where a place of the plan lands inside its document.
export const sectionId = (document: string, section: string) =>
  document + "/" + section;

export function sectionsOf({ view }: WorkspaceDocument): Section[] {
  if ("sections" in view) return view.sections;
  if (view.kind === "original") return view.pages.map(({ section }) => section);
  return [];
}

// A reader anchors individual sections. An editor may only anchor the area.
export function scrollToPlace(
  { document: id, section }: Place,
  find: (id: string) => Pick<Element, "scrollIntoView"> | null,
) {
  if (!section) return;
  const [area] = section.split(".");
  const anchor = find(sectionId(id, section)) ?? find(sectionId(id, area));
  anchor?.scrollIntoView({ block: "start" });
}

export type Locks = { composer: boolean; navigation: boolean; tabs: boolean };

// A pending reply or a part with unsaved text holds the person where they
// are: no new message, no navigation and no other tab.
export function locks(state: {
  pending: boolean;
  dirty: boolean;
  hydrated: boolean;
}): Locks {
  const busy = state.pending || state.dirty;
  return { composer: busy || !state.hydrated, navigation: busy, tabs: busy };
}
