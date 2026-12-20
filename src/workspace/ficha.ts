import {
  fichaSections,
  roleLabels,
  type Row,
  type Shown,
} from "../app/chat/ficha-view";
import type { Ficha, Source } from "../shared/contracts";
import { passageOf, slug, sourceKey } from "./common";
import type { Section } from "./model";

// The Ficha's rows in the words the Ficha tab shows them.
function shown(value: Shown) {
  switch (value.kind) {
    case "value":
    case "confirmed":
      return value.text;
    case "pending":
      return `Pendiente · ${roleLabels[value.role]} · ${value.reason}`;
  }
}

const unique = (sources: Source[]) => [
  ...new Map(sources.map((source) => [sourceKey(source), source])).values(),
];

const rowSection = (row: Row): Section => ({
  id: row.paths[0],
  title: row.label,
  body: shown(row.shown),
  passages: row.sources.map(passageOf),
});

// Each section of the Ficha that holds data, with the Citas of its rows.
export const fichaOutline = (ficha: Ficha): Section[] =>
  fichaSections(ficha).flatMap(({ title, rows }) =>
    rows.length === 0
      ? []
      : [
          {
            id: slug(title),
            title,
            body: rows
              .map((row) => `${row.label}: ${shown(row.shown)}`)
              .join("\n"),
            passages: unique(rows.flatMap((row) => row.sources)).map(passageOf),
          },
        ],
  );

// The rows of the Licitación anterior, one section each.
export const previousRows = (ficha: Ficha): Section[] =>
  fichaSections(ficha).flatMap(({ rows }) =>
    rows.flatMap((row) =>
      row.paths[0].startsWith("previousTender.") ? [rowSection(row)] : [],
    ),
  );
