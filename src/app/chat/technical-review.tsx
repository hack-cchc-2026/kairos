"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { TechnicalView } from "@/server/technical-store";
import type { TechnicalEdit } from "@/tenders/technical-review";
import { api, checked } from "./network";
import { Antecedents, Reference, SourceContext } from "./technical-sources";
import { UniverClause } from "./univer-load";

const endpoint = api.conversations[":id"].technical;
type Clause = TechnicalView["clauses"][number];
type Decision = TechnicalEdit["decision"];

function History({ clause }: { clause: Clause }) {
  const labels = {
    edit: "Edición manual",
    propose: "Propuesta de KAI",
    accept: "Propuesta aceptada",
    reject: "Propuesta rechazada",
  };
  return (
    <details>
      <summary className="cursor-pointer py-3">
        Historial de la cláusula
      </summary>
      <ol className="grid gap-3">
        {clause.history.map((item) => (
          <li key={item.revision}>
            <strong>{labels[item.action]}</strong> ·{" "}
            {item.writer === "user" ? "Comprador" : "KAI"} ·{" "}
            {new Date(item.createdAt).toLocaleString("es-CL")}
            <p>Texto anterior · {item.previous}</p>
            {item.proposal && <p>Propuesta · {item.proposal}</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}

function ClauseList({
  view,
  select,
  selected,
}: {
  view: TechnicalView;
  select: (index: number) => void;
  selected: number;
}) {
  return (
    <aside className="grid min-w-0 content-start gap-4">
      {view.clauses.map((c, i) => (
        <article key={c.id} className="border-b pb-2">
          <Button
            variant={selected === i ? "secondary" : "outline"}
            aria-pressed={selected === i}
            className="h-auto min-h-11 w-full justify-start text-left whitespace-normal"
            onClick={() => select(i)}
          >
            {c.title}
          </Button>
          <p className="mt-2 whitespace-pre-wrap">{c.wording ?? "Pendiente"}</p>
          <Reference source={c.source} />
          {c.pending && <p className="font-medium">Propuesta pendiente</p>}
        </article>
      ))}
      <Antecedents previous={view.previous} />
    </aside>
  );
}

function Suggestion({
  clause,
  decision,
  choose,
}: {
  clause: Clause;
  decision: Decision;
  choose: (value: Decision) => void;
}) {
  if (!clause.pending) return null;
  return (
    <section className="grid gap-2 rounded-lg border p-3">
      <h3 className="font-medium">Propuesta de KAI</h3>
      <p className="whitespace-pre-wrap">{clause.pending}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="min-h-11"
          variant="outline"
          aria-pressed={decision === "accept"}
          onClick={() => choose("accept")}
        >
          Aceptar propuesta
        </Button>
        <Button
          className="min-h-11"
          variant="outline"
          aria-pressed={decision === "reject"}
          onClick={() => choose("reject")}
        >
          Rechazar propuesta
        </Button>
      </div>
      {decision === "accept" && (
        <p>Al guardar, la propuesta reemplazará el texto vigente.</p>
      )}
      {decision === "reject" && (
        <p>Al guardar, se conservará el texto del editor.</p>
      )}
    </section>
  );
}

function Editor({
  clause,
  reader,
  decision,
  choose,
}: {
  clause: Clause;
  reader: React.RefObject<(() => string) | null>;
  decision: Decision;
  choose: (value: Decision) => void;
}) {
  const last = clause.history.find((entry) => entry.action !== "edit");
  return (
    <section className="grid min-w-0 content-start gap-3">
      <h3 className="font-semibold">
        {clause.title} · {clause.id}
      </h3>
      {clause.editable && clause.wording ? (
        <>
          <p>Univer Docs · Se guarda el texto de esta cláusula, sin formato.</p>
          <UniverClause words={clause.wording} readerRef={reader} />
        </>
      ) : (
        <p>Revisa el dato pendiente o vinculado en la Ficha.</p>
      )}
      <Suggestion clause={clause} decision={decision} choose={choose} />
      {last?.action === "reject" && <p>Propuesta rechazada</p>}
      <History clause={clause} />
    </section>
  );
}

function ReviewDialog({
  conversationId,
  close,
  view,
  refresh,
}: {
  conversationId: string;
  close: () => void;
  view: TechnicalView;
  refresh: () => Promise<void>;
}) {
  const [selected, setSelected] = useState(0);
  const [active, show] = useState("");
  const [decision, setDecision] = useState<Decision>("edit");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLDivElement>(null);
  const reader = useRef<(() => string) | null>(null);
  const clause = view.clauses[selected];
  function canLeave() {
    if (busy) return false;
    const local = reader.current ? reader.current() : clause.wording;
    return (
      (decision === "edit" && local === clause.wording) ||
      window.confirm("¿Quieres descartar los cambios sin guardar?")
    );
  }
  function select(index: number) {
    if (index !== selected && !canLeave()) return;
    editor.current?.scrollIntoView({ block: "start" });
    if (index === selected) return;
    setSelected(index);
    setDecision("edit");
    setNotice("");
  }
  async function save() {
    const text = reader.current?.();
    if (!text?.trim()) {
      setNotice("Escribe el texto antes de guardar.");
      return;
    }
    setBusy(true);
    try {
      await checked(
        endpoint.$put({
          param: { id: conversationId },
          json: {
            baseRevision: view.revision,
            clauseId: clause.id,
            text,
            decision,
          },
        }),
      );
      await refresh();
      setDecision("edit");
      setNotice("Cambios guardados.");
    } catch (error) {
      setNotice(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DialogContent
      showCloseButton={false}
      className="max-h-[94dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl"
      onInteractOutside={(e) => e.preventDefault()}
      onEscapeKeyDown={(e) => {
        e.preventDefault();
        if (active) show("");
        else if (canLeave()) close();
      }}
    >
      <DialogHeader>
        <DialogTitle>Bases técnicas</DialogTitle>
        <DialogDescription>
          Versión {view.revision} · Selecciona una cláusula para revisar su
          texto vigente.
        </DialogDescription>
      </DialogHeader>
      <SourceContext.Provider value={{ active, show }}>
        <div
          inert={busy}
          className="grid min-w-0 gap-6 overflow-y-auto px-1 wrap-anywhere sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <ClauseList view={view} selected={selected} select={select} />
          <div ref={editor} className="min-w-0">
            <Editor
              key={clause.id + ":" + view.revision}
              clause={clause}
              reader={reader}
              decision={decision}
              choose={(value) =>
                setDecision(value === decision ? "edit" : value)
              }
            />
          </div>
        </div>
      </SourceContext.Provider>
      <footer className="flex flex-wrap items-center justify-end gap-2">
        <p role="status" className="mr-auto">
          {notice}
        </p>
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => {
            if (canLeave()) close();
          }}
        >
          Cerrar revisión
        </Button>
        <Button
          className="min-h-11"
          disabled={busy || !clause.editable}
          onClick={save}
        >
          Guardar cambios
        </Button>
      </footer>
    </DialogContent>
  );
}

export function TechnicalReview({
  conversationId,
  closed,
}: {
  conversationId: string;
  closed: () => Promise<void>;
}) {
  const [view, setView] = useState<TechnicalView | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function refresh() {
    const response = await checked(
      endpoint.$get({ param: { id: conversationId } }),
    );
    setView(await response.json());
  }
  async function open() {
    setLoading(true);
    setError("");
    try {
      await refresh();
    } catch (error) {
      setError(String(error));
    } finally {
      setLoading(false);
    }
  }
  return (
    <Dialog open={view !== null}>
      <DialogTrigger asChild>
        <Button className="min-h-11" disabled={loading} onClick={open}>
          Revisar Bases técnicas
        </Button>
      </DialogTrigger>
      {error && <p role="alert">{error}</p>}
      {view && (
        <ReviewDialog
          conversationId={conversationId}
          view={view}
          refresh={refresh}
          close={() => {
            setView(null);
            closed().catch((error) => setError(String(error)));
          }}
        />
      )}
    </Dialog>
  );
}
