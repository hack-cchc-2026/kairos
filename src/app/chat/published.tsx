"use client";

import { useEffect, useState } from "react";
import type { Artifact } from "@/shared/contracts";
import type { Original, View, WorkspaceDocument } from "@/workspace/model";
import { Editor } from "./editor";
import { api, checked, originalPath } from "./network";
import type { Landing } from "./shell";

type CopyProps = {
  original: Original;
  paused: boolean;
  lock: (value: boolean) => void;
  readOnly: boolean;
};

type Load =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; copy: Artifact };

function PublishedEditor({ original, paused, lock, readOnly }: CopyProps) {
  const [state, setState] = useState<Load>({ status: "loading" });
  const { conversationId: id, attachmentId } = original;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const request = api.conversations[":id"]["working-copies"][
      ":attachmentId"
    ].$get({ param: { id, attachmentId } }, { init: { signal } });
    void checked(request)
      .then((response) => response.json())
      .then((copy) => {
        if (!signal.aborted) setState({ status: "ready", copy });
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: "failed" });
      });
    return () => controller.abort();
  }, [id, attachmentId]);
  switch (state.status) {
    case "loading":
      return (
        <p className="p-4" role="status">
          Abriendo Univer Docs…
        </p>
      );
    case "failed":
      return (
        <p className="p-4" role="alert">
          No se pudo abrir el documento. Vuelve a abrir la pestaña o{" "}
          <a className="underline" href={originalPath(original)} download>
            descarga el original
          </a>
          .
        </p>
      );
    case "ready":
      return (
        <Editor
          id={id}
          base={state.copy}
          lock={lock}
          workingCopy
          label={"Editor de " + state.copy.title}
          readOnly={readOnly}
          saved={(copy) => setState({ status: "ready", copy })}
          turnPending={paused}
        />
      );
  }
}

function citedPage(landing: Landing | null, id: string) {
  if (landing?.place.document !== id) return;
  return /^page-([1-9]\d*)$/.exec(landing.place.section ?? "")?.[1];
}

type Published = Extract<View, { kind: "published" | "published-pdf" }>;

function showOriginal(
  view: Published,
  closed: boolean,
  page: string | undefined,
) {
  if (view.kind === "published-pdf") return true;
  return view.pdf && (closed || page !== undefined);
}

export function PublishedDocument({
  document,
  view,
  landing,
  paused,
  lock,
}: {
  document: WorkspaceDocument;
  view: Published;
  landing: Landing | null;
  paused: boolean;
  lock: (value: boolean) => void;
}) {
  const page = citedPage(landing, document.id);
  const { original } = view;
  if (showOriginal(view, document.source, page))
    return (
      <iframe
        title={"PDF original: " + document.title}
        src={
          originalPath(original) +
          "/view#page=" +
          (page ?? "1") +
          "&navpanes=0&view=FitH"
        }
        className="size-full border-0"
      />
    );
  return (
    <PublishedEditor
      key={original.attachmentId}
      original={original}
      lock={lock}
      paused={paused}
      readOnly={document.source}
    />
  );
}
