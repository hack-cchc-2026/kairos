import { isPdfName, type Source, type Thread } from "../shared/contracts";
import {
  attachmentDocument,
  pageSection,
  passageOf,
  sourceKey,
  type Outline,
} from "./common";
import type { Original, Section } from "./model";

export const publishedFolder = "Documentos publicados";

type Publication = {
  title: string;
  name: string;
  original: Original;
  section: "bases" | "annexes" | null;
};

function publication(file: Thread["files"][number]): Publication | null {
  const { originalId, conversationId, name, publishedTitle, publishedSection } =
    file;
  const title = publishedTitle?.trim();
  if (!title || !originalId) return null;
  return {
    title,
    name,
    original: { conversationId, attachmentId: originalId },
    section: publishedSection ?? null,
  };
}

export function publicationsOf(files: Thread["files"]) {
  const found = new Map<string, Publication>();
  for (const file of files) {
    const item = publication(file);
    if (item) found.set(item.original.attachmentId, item);
  }

  return found;
}

function citedPages(own: Source[]): Section[] {
  const distinct = new Map(own.map((source) => [sourceKey(source), source]));
  const pages = Map.groupBy(distinct.values(), ({ page }) => page);

  return [...pages.keys()]
    .sort((a, b) => a - b)
    .map((page) => ({
      id: pageSection(page),
      title: "Página " + page,
      body: "",
      passages: (pages.get(page) ?? []).map(passageOf),
    }));
}

export function publishedOutlines(
  publications: Map<string, Publication>,
  sources: Source[],
  closed: boolean,
): Outline[] {
  const cited = Map.groupBy(sources, ({ attachmentId }) => attachmentId);

  return [...publications].map(([id, { title, name, original, section }]) => {
    const sections = citedPages(cited.get(id) ?? []);

    return {
      document: {
        id: attachmentDocument(id),
        title,
        folder: publishedFolder,
        icon: "draft",
        meta: "Copia de trabajo de " + name,
        stage: section,
        source: closed,
        view: { kind: "published", original, pdf: isPdfName(name), sections },
      },
      sections,
    };
  });
}

export function publishedBases(published: Outline[]): Outline | undefined {
  const copy = published.find(({ document }) => document.stage === "bases");
  if (copy?.document.view.kind !== "published" || !copy.document.view.pdf)
    return;
  const { original } = copy.document.view;
  const sections = copy.sections.length
    ? copy.sections
    : [{ id: pageSection(1), title: "Página 1", body: "", passages: [] }];
  return {
    document: {
      id: "tender-bases",
      title: "Bases",
      folder: "Licitación",
      stage: "bases",
      icon: "book",
      meta: "PDF original",
      source: true,
      view: { kind: "published-pdf", original, sections },
    },
    sections,
  };
}
