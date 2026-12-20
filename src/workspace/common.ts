import {
  isPdfName,
  pageKey,
  type Artifact,
  type Message,
  type Source,
  type Thread,
} from "../shared/contracts";
import { z } from "zod";
import { isPending } from "../tenders/costing";
import type {
  AnnexField,
  PublicTender,
  TenderDocument,
} from "../tenders/schema";
import { numberedAnnexes } from "../tenders/passages";
import type {
  Entry,
  Original,
  Passage,
  PdfPage,
  Place,
  Section,
  View,
  WorkspaceDocument,
} from "./model";

// A document with every section it has, whether or not its view carries them.
// Stages take their steps from these sections and the graph its nodes.
export type Outline = { document: WorkspaceDocument; sections: Section[] };

export type Clause = NonNullable<TenderDocument["bases"]>["technical"][number];
type Annex = NonNullable<TenderDocument["annexes"]>[number];

// A document is filed only when it has sections to show.
export const filed = (
  document: WorkspaceDocument,
  sections: Section[],
): Outline[] => (sections.length === 0 ? [] : [{ document, sections }]);

export const passageOf = (source: Source): Passage => ({
  label: `${source.name} · pág. ${source.page}`,
  source,
});

export const sourceKey = ({ attachmentId, page, quote }: Source) =>
  `${attachmentId}:${page}:${quote}`;

export const attachmentDocument = (id: string) => "attachment:" + id;

export const pageSection = (page: number) => "page-" + page;

const pageCount = (pages: number) =>
  pages ? count(pages, "página citada", "páginas citadas") : "PDF original";

type Upload = { name: string; sources: Source[]; original: Original | null };

export function keptOriginal({
  conversationId,
  originalId,
  pdfSource,
}: Thread["files"][number]): {
  citedAttachmentId: string;
  original: Original;
} | null {
  if (originalId !== null)
    return {
      citedAttachmentId: originalId,
      original: { conversationId, attachmentId: originalId },
    };
  if (pdfSource)
    return {
      citedAttachmentId: pdfSource.localId,
      original: {
        conversationId: pdfSource.conversationId,
        attachmentId: pdfSource.attachmentId,
      },
    };
  return null;
}

export const pdfOriginals = (files: Thread["files"]) =>
  new Map(
    files.flatMap((file) => {
      const kept = keptOriginal(file);
      return kept && isPdfName(file.name)
        ? [[kept.citedAttachmentId, kept.original] as const]
        : [];
    }),
  );

function byAttachment(sources: Source[], files: Thread["files"]) {
  const groups = new Map<string, Upload>();
  const distinct = new Map(
    sources.map((source) => [sourceKey(source), source]),
  );
  const cited = Map.groupBy(distinct.values(), (source) => source.attachmentId);

  for (const [id, own] of cited)
    groups.set(id, { name: own[0].name, sources: own, original: null });

  for (const file of files) {
    const kept = keptOriginal(file);
    if (!kept) continue;
    const group = groups.get(kept.citedAttachmentId) ?? {
      name: file.name,
      sources: [],
      original: null,
    };
    group.original = kept.original;
    groups.set(kept.citedAttachmentId, group);
  }
  return groups;
}

export function uploadedFiles(
  read: {
    sources: Source[];
    texts: Map<string, string>;
    files: Thread["files"];
  },
  filing: { folder: string; stage: string | null },
): Outline[] {
  const uploads = byAttachment(read.sources, read.files);
  return [...uploads].flatMap(
    ([id, { name, sources: own, original: file }]) => {
      const pdf = isPdfName(name);
      const original = pdf ? file : null;
      const pages = [...new Set(own.map(({ page }) => page))]
        .sort((a, b) => a - b)
        .flatMap((number): PdfPage[] => {
          const body = read.texts.get(
            pageKey({ attachmentId: id, page: number }),
          );

          if (body === undefined && original === null) return [];

          return [
            {
              number,
              section: {
                id: pageSection(number),
                title: "Página " + number,
                body: body ?? "",
                passages: own.flatMap((source) =>
                  source.page === number ? [passageOf(source)] : [],
                ),
              },
            },
          ];
        });

      if (pages.length === 0 && !original) return [];

      const sections = pages.map(({ section }) => section);
      const view: View = pdf
        ? { kind: "original", original, pages }
        : { kind: "reader", sections };

      return [
        {
          document: {
            id: attachmentDocument(id),
            title: name,
            folder: filing.folder,
            icon: "text",
            meta: pageCount(sections.length),
            stage: filing.stage,
            source: true,
            view,
          },
          sections,
        },
      ];
    },
  );
}

export function pagePlace(outlines: Outline[]) {
  const shown = new Set(
    outlines.flatMap(({ document, sections }) =>
      sections.map(({ id }) => document.id + "/" + id),
    ),
  );

  return (source: Source): Place | null => {
    const place = {
      document: attachmentDocument(source.attachmentId),
      section: pageSection(source.page),
    };

    return shown.has(place.document + "/" + place.section) ? place : null;
  };
}

export const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

export const excerpt = (text: string, length = 160) =>
  text.length <= length ? text : text.slice(0, length - 1).trimEnd() + "…";

// The Licitación names its workspace once someone wrote the name. Until then
// the conversation's title does.
export const nameOr = (
  name: PublicTender["general"]["name"] | undefined,
  title: string,
) => (name === undefined || isPending(name) ? title : name);

export const slug = (title: string) =>
  title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

const mark = z.object({ pending: z.object({ reason: z.string() }) });

// A published or written text, or the Pendiente that stands in its place.
export function shownText(value: string | z.infer<typeof mark>) {
  const words = z.string().safeParse(value);

  return words.success
    ? words.data
    : "Pendiente · " + mark.parse(value).pending.reason;
}

export const clauseSection =
  (passages: (clause: Clause) => Passage[]) =>
  (clause: Clause): Section => ({
    id: clause.id,
    title: clause.title,
    body: shownText(clause.text),
    passages: passages(clause),
  });

const fieldLine = (field: AnnexField) =>
  field.type === "table"
    ? `${field.label}: ${field.columns.map((column) => column.label).join(", ")}`
    : field.label;

export const annexSections = (
  annexes: Annex[],
  heading = (title: string, number: number) => `Anexo ${number} · ${title}`,
): Section[] =>
  numberedAnnexes(annexes).map(({ number, annex }) => ({
    id: annex.id,
    title: heading(annex.title, number),
    body: annex.fields.map(fieldLine).join("\n"),
    passages: [],
  }));

// One entry per assistant reply that carries Citas. The reply is already in
// the conversation, so its words are no private instruction.
export function citedReplies(
  who: string,
  messages: Message[],
  placeOf: (source: Source) => Place | null,
): Entry[] {
  return messages.flatMap(({ id, role, text, sources, createdAt }) =>
    role === "assistant" && sources.length > 0
      ? [
          {
            id: "message:" + id,
            at: createdAt,
            who,
            stage: null,
            action: "Respondió con " + count(sources.length, "Cita", "Citas"),
            detail: excerpt(text),
            passages: sources.map(passageOf),
            places: sources.flatMap((source) => placeOf(source) ?? []),
          },
        ]
      : [],
  );
}

// Newest first. A fact the store keeps no date for goes last.
export const newestFirst = (entries: Entry[]) =>
  [...entries].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));

// The conversation's Borrador, filed with the documents of its side.
export const draftOutline = (
  artifact: Artifact | null,
  folder: string,
  closed: boolean,
): Outline[] =>
  artifact
    ? [
        {
          document: {
            id: "draft",
            title: artifact.title,
            folder,
            icon: "draft",
            meta: "Versión " + artifact.revision,
            stage: null,
            source: closed,
            view: { kind: "draft" },
          },
          sections: [],
        },
      ]
    : [];

export const draftEntry = (
  agent: string,
  artifact: Artifact | null,
): Entry[] =>
  artifact
    ? [
        {
          id: "draft:" + artifact.revision,
          at: artifact.createdAt,
          who: artifact.author === "user" ? "Tú" : agent,
          stage: null,
          action:
            artifact.author === "user"
              ? "Guardaste el Borrador"
              : "Redactó el Borrador",
          detail: artifact.title,
          version: artifact.revision,
          passages: [],
          places: [{ document: "draft" }],
        },
      ]
    : [];
