import type { MemorySettings, Message } from "../shared/contracts";

type Summary = { summary: string; through: number };
type Entry = Pick<Message, "role" | "text"> & { position: number };
const summaryLimit = 4000;

export function activeNotes(settings?: MemorySettings) {
  return settings?.enabled ? settings.notes : undefined;
}
function excerpt(entry: Entry) {
  const text = entry.text.replace(/\s+/gu, " ").trim();
  const chars = Array.from(text);
  const snippet =
    chars.length <= 300
      ? text
      : chars.slice(0, 200).join("") + " … " + chars.slice(-95).join("");
  return entry.role + ": " + snippet;
}
function append(summary: string, entry: Entry) {
  const lines = summary ? summary.split("\n") : [];
  lines.push(excerpt(entry));
  while (lines.join("\n").length > summaryLimit) lines.splice(2, 2);
  return lines.join("\n");
}
export function compact(previous: Summary, entries: Entry[]) {
  let state = previous;
  for (const entry of entries) {
    if (entry.position <= state.through) continue;
    state = { summary: append(state.summary, entry), through: entry.position };
  }
  return state;
}
