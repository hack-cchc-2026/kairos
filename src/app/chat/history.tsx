"use client";

import { useState } from "react";
import { ChevronRightIcon, FileTextIcon } from "lucide-react";
import type { Entry, Stage, WorkspaceDocument } from "@/workspace/model";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Reference } from "./thread";
import {
  countLabel,
  filterEntries,
  placeLabel,
  stageLine,
  timeLabel,
  zone,
} from "./history-rules";
import type { Open } from "./shell";
import "./history.css";

type Props = {
  entries: Entry[];
  stages: Stage[];
  // Names the places an entry links to.
  documents: WorkspaceDocument[];
  subject: "Licitación" | "Oferta";
  onOpen: Open;
};

function Filter({
  label,
  title,
  pressed,
  choose,
}: {
  label: string;
  title: string;
  pressed: boolean;
  choose: () => void;
}) {
  return (
    <Button
      variant={pressed ? "secondary" : "ghost"}
      title={title}
      aria-pressed={pressed}
      onClick={choose}
    >
      {label}
    </Button>
  );
}

function Changes({ before, after }: NonNullable<Entry["change"]>) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="compare">
          <ChevronRightIcon />
          Ver cambios
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="changes">
        <strong>Anterior</strong>
        <p>{before}</p>
        <strong>Actualización</strong>
        <p>{after}</p>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Links({
  entry,
  documents,
  onOpen,
}: Pick<Props, "documents" | "onOpen"> & { entry: Entry }) {
  if (!entry.passages.length && !entry.places.length) return null;
  return (
    <div className="links">
      {entry.passages.map(({ source }, i) => (
        <Reference key={"cita" + i} source={source} />
      ))}
      {entry.places.map((place, i) => (
        <Button
          key={"place" + i}
          variant="outline"
          className="evidence"
          disabled={onOpen === null}
          onClick={() => onOpen?.(place)}
        >
          <FileTextIcon />
          <span>{placeLabel(place, documents)}</span>
        </Button>
      ))}
    </div>
  );
}

function Row({
  entry,
  stages,
  documents,
  now,
  onOpen,
}: Omit<Props, "entries" | "subject"> & { entry: Entry; now: Date }) {
  const line = stageLine(entry, stages);
  return (
    <li>
      <div className="who">
        <strong>{entry.who}</strong>
        {entry.at && (
          <time dateTime={entry.at}>{timeLabel(entry.at, now, zone)}</time>
        )}
        {line && <small>{line}</small>}
      </div>
      <h3>{entry.action}</h3>
      {entry.detail && <p>{entry.detail}</p>}
      {entry.change && <Changes {...entry.change} />}
      <Links entry={entry} documents={documents} onOpen={onOpen} />
    </li>
  );
}

// The activity of a Licitación or an Oferta: every stored fact, newest first
// as the entries arrive, filtered by stage.
export function HistoryView({
  entries,
  stages,
  documents,
  subject,
  onOpen,
}: Props) {
  const [stage, setStage] = useState<string | null>(null);
  const shown = filterEntries(entries, stage);
  const now = new Date();
  return (
    <section className="history" aria-label={`Actividad de la ${subject}`}>
      <div className="historyHeading">
        <h2>Actividad de la {subject}</h2>
        <span>{countLabel(shown.length)}</span>
      </div>
      <div
        className="stages"
        role="group"
        aria-label="Filtrar por paso del plan"
      >
        <Filter
          label="Todos"
          title="Todos los pasos"
          pressed={stage === null}
          choose={() => setStage(null)}
        />
        {stages.map(({ id, name, short }) => (
          <Filter
            key={id}
            label={short}
            title={name}
            pressed={stage === id}
            choose={() => setStage(id)}
          />
        ))}
      </div>
      <div className="historyScroll">
        {shown.length ? (
          <ol>
            {shown.map((entry) => (
              <Row
                key={entry.id}
                entry={entry}
                stages={stages}
                documents={documents}
                now={now}
                onOpen={onOpen}
              />
            ))}
          </ol>
        ) : (
          <p className="emptyLog">
            {stage === null
              ? "Todavía no hay registros en la actividad."
              : "Todavía no hay registros en este paso."}
          </p>
        )}
      </div>
    </section>
  );
}
