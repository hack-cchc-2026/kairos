"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Artifact } from "@/shared/contracts";
import { workingCopyBody } from "@/shared/working-copy";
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
  workingCopy?: boolean;
  label?: string;
  readOnly?: boolean;
  saved: (artifact: Artifact) => void;
  lock: (value: boolean) => void;
};

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

const bodySchema = (workingCopy?: boolean) =>
  workingCopy ? workingCopyBody : univerBody;

export function readBody(reader: DocumentReader, workingCopy?: boolean) {
  const body = bodySchema(workingCopy).safeParse(reader.current?.());
  if (!body.success)
    throw new Error(
      "No se pudo guardar este contenido. Revisa el formato y quita las tablas o imágenes que hayas pegado.",
    );
  return body.data;
}

async function saveDocument(
  id: string,
  { documentId, title }: Artifact,
  reader: DocumentReader,
  baseRevision: number,
  workingCopy?: boolean,
) {
  const document = readBody(reader, workingCopy);
  if (workingCopy) {
    const response = await checked(
      api.conversations[":id"]["working-copies"][":attachmentId"].$put({
        param: { id, attachmentId: documentId },
        json: { document, baseRevision },
      }),
    );
    return response.json();
  }
  const response = await checked(
    api.conversations[":id"].artifacts[":documentId"].revisions.$post({
      param: { id, documentId },
      json: { title, document, baseRevision },
    }),
  );
  return response.json();
}

function useDocumentSave({ id, base, saved, lock, workingCopy }: Props) {
  const reader: DocumentReader = useRef(null);
  const queue = useRef<ReturnType<typeof autosave> | null>(null);
  const [error, setError] = useState("");
  const committed = useEffectEvent(saved);
  useEffect(() => {
    const saving = autosave({
      revision: base.revision,
      write: (revision) =>
        saveDocument(id, base, reader, revision, workingCopy),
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
  }, [id, base, lock, workingCopy]);
  return { reader, queue, error };
}

function DocumentSession(props: Props) {
  const { reader, queue, error } = useDocumentSave(props);
  const [content] = useState(() =>
    bodySchema(props.workingCopy).safeParse(props.base.document),
  );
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
        readOnly={props.readOnly}
        label={props.label}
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
