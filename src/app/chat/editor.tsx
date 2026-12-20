"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Artifact } from "@/shared/contracts";
import { univerBody } from "@/shared/univer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { autosave } from "./autosave";
import { api, checked } from "./network";
import type { DocumentReader } from "./univer-document";
import { UniverDocument } from "./univer-load";

type Props = {
  base: Artifact;
  turnPending: boolean;
  id: string;
  saved: (artifact: Artifact) => void;
  lock: (value: boolean) => void;
};

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

async function saveDocument(
  id: string,
  { documentId, title }: Artifact,
  reader: DocumentReader,
  baseRevision: number,
) {
  const body = univerBody.safeParse(reader.current?.());
  if (!body.success)
    throw new Error(
      "No se pudo guardar este contenido. Revisa el formato y quita las tablas o imágenes que hayas pegado.",
    );
  const response = await checked(
    api.conversations[":id"].artifacts[":documentId"].revisions.$post({
      param: { id, documentId },
      json: { title, document: body.data, baseRevision },
    }),
  );
  return response.json();
}

function useDocumentSave({ id, base, saved, lock }: Props) {
  const reader: DocumentReader = useRef(null);
  const queue = useRef<ReturnType<typeof autosave> | null>(null);
  const [error, setError] = useState("");
  const committed = useEffectEvent(saved);
  useEffect(() => {
    const saving = autosave({
      revision: base.revision,
      write: (revision) => saveDocument(id, base, reader, revision),
      lock(dirty) {
        if (dirty) window.addEventListener("beforeunload", warnBeforeLeaving);
        else window.removeEventListener("beforeunload", warnBeforeLeaving);
        lock(dirty);
      },
      failed: setError,
      saved: committed,
    });
    queue.current = saving;
    return () => {
      queue.current = null;
      saving.dispose();
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      lock(false);
    };
  }, [id, base, lock]);
  return { reader, queue, error };
}

function DocumentSession(props: Props) {
  const { reader, queue, error } = useDocumentSave(props);
  const [content] = useState(() => univerBody.safeParse(props.base.document));
  if (!content.success)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          No se pudo abrir esta versión del documento. Vuelve a cargar la página
          para obtener la última versión guardada.
        </AlertDescription>
      </Alert>
    );
  return (
    <div
      inert={props.turnPending}
      className="relative size-full inert:opacity-60"
    >
      <UniverDocument
        document={content.data}
        readerRef={reader}
        onEdit={() => queue.current?.edit()}
      />
      {error && (
        <Alert
          variant="destructive"
          className="absolute inset-x-2 bottom-2 z-10 w-auto"
        >
          <AlertDescription>
            {error}
            <Button
              type="button"
              variant="outline"
              onClick={() => queue.current?.retry()}
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function Editor({ base, saved, ...props }: Props) {
  const [session, setSession] = useState({
    opened: base,
    revision: base.revision,
  });
  if (base.revision > session.revision)
    setSession({ opened: base, revision: base.revision });

  function commit(artifact: Artifact) {
    setSession({ opened: session.opened, revision: artifact.revision });
    saved(artifact);
  }

  return (
    <DocumentSession
      key={session.opened.revision}
      base={session.opened}
      saved={commit}
      {...props}
    />
  );
}
