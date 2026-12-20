import type { Source } from "../shared/contracts";

// What a person sees for one Licitación or Oferta: the plan, the documents,
// the history and the graph. All of it is derived on each read from the
// Thread, the Ficha and the Oferta. Nothing here is stored or sent back.

export type StageStatus = "done" | "current" | "pending" | "review";

// Where a click lands: a document, and a section inside it when known.
export type Place = { document: string; section?: string };

export type Step = {
  title: string;
  status: Exclude<StageStatus, "review">;
  place: Place;
};

export type Stage = {
  id: string;
  name: string;
  // Name of the stage in the history filter.
  short: string;
  status: StageStatus;
  // Why the stage needs the person again. Present only when status is review.
  reason?: string;
  steps: Step[];
};

export type Passage = { label: string; source: Source };

export type Section = {
  id: string;
  title: string;
  body: string;
  passages: Passage[];
};

export type Original = { conversationId: string; attachmentId: string };

export type PdfPage = { number: number; section: Section };

export type DocumentIcon =
  "draft" | "text" | "book" | "form" | "checklist" | "scroll";

// How the middle pane shows a document. The reader kinds carry their text.
// The others mount the editor that already owns that part.
export type View =
  | { kind: "reader"; sections: Section[] }
  | { kind: "original"; original: Original | null; pages: PdfPage[] }
  | { kind: "technical"; sections: Section[] }
  | { kind: "recovered"; attachmentId: string; sections: Section[] }
  | { kind: "published-pdf"; original: Original; sections: Section[] }
  | { kind: "published"; original: Original; pdf: boolean; sections: Section[] }
  | { kind: "ficha" }
  | { kind: "draft" }
  | { kind: "offer" };

export type WorkspaceDocument = {
  id: string;
  title: string;
  folder: string;
  icon: DocumentIcon;
  meta: string;
  stage: string | null;
  // A source is read-only for this account.
  source: boolean;
  view: View;
};

export type Entry = {
  id: string;
  // ISO date of the stored fact, or null when the row keeps none.
  at: string | null;
  who: string;
  stage: string | null;
  action: string;
  detail: string;
  version?: number;
  passages: Passage[];
  places: Place[];
  change?: { before: string; after: string };
};

export type NodeKind =
  "current" | "previous" | "document" | "section" | "passage";

export type GraphNode = {
  key: string;
  kind: NodeKind;
  label: string;
  title: string;
  detail: string;
  place?: Place;
  source?: Source;
};

export type Graph = {
  nodes: GraphNode[];
  edges: [from: string, to: string][];
};

export type Phase = "preparing" | "reviewing" | "published" | "sent";

// One row of the home list.
export type Listing = {
  conversationId: string;
  title: string;
  entity: string;
  code: string | null;
  phase: Phase;
  // ISO date of the closing, or null while the schedule has none.
  closing: string | null;
  // Published or sent: every document is read-only.
  closed: boolean;
};

export type Workspace = Omit<Listing, "conversationId"> & {
  agent: "KAI" | "Bob";
  // Title for the header, short enough for one line.
  short: string;
  stages: Stage[];
  documents: WorkspaceDocument[];
  entries: Entry[];
  graph: Graph;
};
