import type { Entry, Place, Stage, WorkspaceDocument } from "@/workspace/model";
import { sectionsOf } from "./shell";

// The zone the product shows its dates in. A fixed zone keeps the server and
// the browser on the same label.
export const zone = "America/Santiago";

// Entries of one stage, or all of them when the stage is null (Todos).
export function filterEntries(entries: Entry[], stage: string | null) {
  return stage === null
    ? entries
    : entries.filter((entry) => entry.stage === stage);
}

export function countLabel(count: number) {
  return `${count.toLocaleString("es-CL")} ${count === 1 ? "registro" : "registros"}`;
}

const day = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone });

// The hour for a fact of today, the day otherwise, and the year only when it
// is not the current one.
export function timeLabel(at: string, now: Date, timeZone: string) {
  const date = new Date(at);
  const [today, then] = [now, date].map((d) => day(timeZone).format(d));
  if (today === then)
    return new Intl.DateTimeFormat("es-CL", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  return new Intl.DateTimeFormat("es-CL", {
    timeZone,
    day: "numeric",
    month: "short",
    year: today.slice(0, 4) === then.slice(0, 4) ? undefined : "numeric",
  }).format(date);
}

export function stageLine(entry: Entry, stages: Stage[]) {
  const name = stages.find((stage) => stage.id === entry.stage)?.name;
  const parts = [name, entry.version && `v${entry.version}`].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function sectionTitle(document: WorkspaceDocument, section: string) {
  return sectionsOf(document).find(({ id }) => id === section)?.title;
}

export function placeLabel(place: Place, documents: WorkspaceDocument[]) {
  const document = documents.find(({ id }) => id === place.document);
  if (!document) return "Documento";
  const section = place.section && sectionTitle(document, place.section);
  return section ? `${document.title} · ${section}` : document.title;
}
