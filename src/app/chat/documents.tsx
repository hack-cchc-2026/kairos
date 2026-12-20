import type { ReactNode, Ref } from "react";
import {
  BookOpenIcon,
  BellIcon,
  ClipboardListIcon,
  FilePenLineIcon,
  FileTextIcon,
  HistoryIcon,
  ListChecksIcon,
  NetworkIcon,
  ScrollTextIcon,
  type LucideIcon,
} from "lucide-react";
import type { Artifact, Thread } from "@/shared/contracts";
import type { OfferView } from "@/server/offer-thread";
import type {
  DocumentIcon,
  Place,
  View,
  Workspace,
  WorkspaceDocument,
} from "@/workspace/model";
import { RecoveredFile, ReviewArea } from "./repurchase";
import { FichaView } from "./ficha";
import { HistoryView } from "./history";
import { KnowledgeView } from "./knowledge";
import { Quantities } from "./quantities";
import { OfferPanel } from "./offer";
import { Editor } from "./editor";
import { reviewable } from "./parts";
import { OriginalPdf } from "./original";
import { PublishedDocument } from "./published";
import { Reader } from "./reader";
import { sectionsOf, views, type Landing, type ViewTab } from "./shell";
import { TechnicalReview } from "./technical-review";
import { UrgentActionsPanel } from "./urgent-actions-panel";
import type { UrgentCard, urgentActionsOf } from "./urgent-actions-view";
import type { ActionResult } from "./urgent-results";

// What a document view receives from the workspace.
export type DocumentContext = {
  id: string | null;
  thread: Thread;
  offer: OfferView | null;
  busy: boolean;
  turnPending: boolean;
  lock: (value: boolean) => void;
  refresh: (id: string) => Promise<void>;
  requestReview: () => void;
  saveDocument: (artifact: Artifact) => void;
  saveOffer: (offer: OfferView) => void;
  workspace: Workspace;
  // Opens a place of a document and brings its section into view.
  visit: (place: Place) => void;
  landing: Landing | null;
  urgent?: NonNullable<ReturnType<typeof urgentActionsOf>> & {
    heading: Ref<HTMLHeadingElement>;
    requestKai: (
      text: string,
      admitted: (messageId: string) => void,
    ) => Promise<ActionResult>;
    maxMessageChars: number;
    refresh: (id: string) => Promise<UrgentCard[]>;
  };
};

export const icons: Record<DocumentIcon, LucideIcon> = {
  draft: FilePenLineIcon,
  text: FileTextIcon,
  book: BookOpenIcon,
  form: ListChecksIcon,
  checklist: ClipboardListIcon,
  scroll: ScrollTextIcon,
};

const read = (context: DocumentContext, document: WorkspaceDocument) => (
  <Reader
    document={document}
    sections={sectionsOf(document)}
    pages={context.thread.tender?.pages ?? {}}
  />
);

// The Bases técnicas are the one home of their review while the Licitación
// can change. Closing it reads the workspace again.
const technical = (context: DocumentContext, document: WorkspaceDocument) => {
  const { id, thread, refresh } = context;
  return (
    <Reader
      document={document}
      sections={sectionsOf(document)}
      pages={thread.tender?.pages ?? {}}
    >
      {id && reviewable(thread.tender) && (
        <TechnicalReview conversationId={id} closed={() => refresh(id)} />
      )}
    </Reader>
  );
};

function published(
  { landing, turnPending, lock }: DocumentContext,
  document: WorkspaceDocument,
) {
  const { view } = document;
  if (view.kind !== "published" && view.kind !== "published-pdf") return null;
  return (
    <PublishedDocument
      document={document}
      view={view}
      landing={landing}
      paused={turnPending}
      lock={lock}
    />
  );
}

type Entry = {
  // The tab's name, when the editor keeps one whatever the document's title.
  label: string | null;
  render: (context: DocumentContext, document: WorkspaceDocument) => ReactNode;
};

// One entry per kind of view. The editors that open by themselves keep the
// names their tabs always had; a reader takes the document's title.
const entries: Record<View["kind"], Entry> = {
  ficha: {
    label: "Ficha",
    render: ({ id, thread, busy, lock, refresh }) =>
      thread.tender && (
        <>
          <ReviewArea
            id={id}
            ficha={thread.tender}
            refresh={refresh}
            lock={lock}
          />
          {id && thread.tender.status === "draft" && (
            <Quantities
              id={id}
              rows={thread.tender.quantityRows ?? []}
              checks={thread.tender.quantityChecks ?? []}
              refresh={refresh}
            />
          )}
          <FichaView ficha={thread.tender} hideReviewLink={busy} />
        </>
      ),
  },
  offer: {
    label: "Oferta",
    render: ({ id, offer, saveOffer, lock, busy, requestReview }) =>
      offer &&
      id && (
        <OfferPanel
          offer={offer}
          conversationId={id}
          saved={saveOffer}
          busy={busy}
          requestReview={requestReview}
          lock={lock}
        />
      ),
  },
  draft: {
    label: "Borrador",
    render: ({ id, thread, lock, saveDocument, turnPending }) =>
      thread.artifact &&
      id && (
        <Editor
          key={thread.artifact.documentId}
          base={thread.artifact}
          id={id}
          lock={lock}
          saved={saveDocument}
          turnPending={turnPending}
        />
      ),
  },
  reader: { label: null, render: read },
  original: {
    label: null,
    render: ({ thread, landing }, document) =>
      document.view.kind === "original" && (
        <OriginalPdf
          document={document}
          view={document.view}
          texts={thread.tender?.pages ?? {}}
          landing={landing}
        />
      ),
  },
  technical: { label: null, render: technical },
  published: { label: null, render: published },
  "published-pdf": { label: null, render: published },
  recovered: {
    label: null,
    render: ({ id, thread, lock, refresh }, document) =>
      document.view.kind === "recovered" &&
      thread.tender && (
        <Reader document={document} sections={[]} pages={{}}>
          <RecoveredFile
            id={id}
            ficha={thread.tender}
            key={document.id}
            attachmentId={document.view.attachmentId}
            sections={document.view.sections}
            refresh={refresh}
            lock={lock}
          />
        </Reader>
      ),
  },
};

export type Tab = {
  title: string;
  icon: LucideIcon;
  framed: boolean;
  render: (context: DocumentContext) => ReactNode;
};

// The tabs that are no document, by id, named as in the demo with the
// glossary's word for the history.
const viewTabs: Record<ViewTab, Tab> = {
  "urgent-actions": {
    title: "Acciones urgentes",
    icon: BellIcon,
    framed: true,
    render: ({ urgent, thread, busy, lock }) =>
      urgent && (
        <UrgentActionsPanel
          cards={urgent.cards}
          review={urgent.review}
          messages={thread.messages}
          turnStatus={thread.status}
          blocked={busy}
          heading={urgent.heading}
          lock={lock}
          refresh={urgent.refresh}
          requestKai={urgent.requestKai}
          maxChars={urgent.maxMessageChars}
        />
      ),
  },
  knowledge: {
    title: "Oportunidad",
    icon: NetworkIcon,
    framed: false,
    render: ({ workspace, busy, visit }) => (
      <KnowledgeView graph={workspace.graph} onOpen={busy ? null : visit} />
    ),
  },
  history: {
    title: "Actividad",
    icon: HistoryIcon,
    framed: false,
    render: ({ workspace, busy, visit }) => (
      <HistoryView
        entries={workspace.entries}
        stages={workspace.stages}
        documents={workspace.documents}
        subject={workspace.agent === "KAI" ? "Licitación" : "Oferta"}
        onOpen={busy ? null : visit}
      />
    ),
  },
};

const fullPage = new Set<View["kind"]>(["draft", "published", "published-pdf"]);
const fillsPane = (view: View) =>
  fullPage.has(view.kind) || (view.kind === "original" && view.original !== null);


// What the strip shows for a tab id, or null when nothing answers to it.
export function tabOf(workspace: Workspace, id: string): Tab | null {
  const document = workspace.documents.find((d) => d.id === id);
  if (!document) {
    const view = views.find((v) => v === id);
    return view ? viewTabs[view] : null;
  }
  const { label, render } = entries[document.view.kind];
  return {
    title: label ?? document.title,
    icon: icons[document.icon],
    framed: !fillsPane(document.view),
    render: (context) => render(context, document),
  };
}
