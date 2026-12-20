"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { UniverDocsCorePreset } from "@univerjs/preset-docs-core";
import spanish from "@univerjs/preset-docs-core/locales/es-ES";
import {
  CommandType,
  createUniver,
  LifecycleStages,
  LocaleType,
} from "@univerjs/presets";
import "@univerjs/preset-docs-core/lib/index.css";

export type ClauseReader = RefObject<(() => string) | null>;

function documentBody(words: string) {
  const dataStream = words.replace(/\r\n?|\n/g, "\r") + "\r\n";
  const paragraphs = Array.from(dataStream.matchAll(/\r/g), (match) => ({
    startIndex: match.index,
    paragraphId: crypto.randomUUID(),
  }));
  return {
    dataStream,
    paragraphs,
    sectionBreaks: [
      { sectionId: crypto.randomUUID(), startIndex: dataStream.length - 1 },
    ],
  };
}

export default function UniverClause({
  words,
  readerRef,
  label = "Editor de cláusula",
  releaseFocus,
  onChange,
}: {
  words: string;
  readerRef?: ClauseReader;
  label?: string;
  releaseFocus?: () => void;
  onChange?: (text: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const changed = useEffectEvent((text: string) => onChange?.(text));
  const release = useEffectEvent(() => releaseFocus?.());
  const focus = releaseFocus !== undefined;
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const mount = () => {
      const { univer, univerAPI } = createUniver({
        locale: LocaleType.ES_ES,
        locales: { [LocaleType.ES_ES]: spanish },
        presets: [
          UniverDocsCorePreset({
            container,
            header: false,
            footer: false,
            toolbar: false,
            contextMenu: false,
            disableAutoFocus: true,
          }),
        ],
      });
      const doc = univerAPI.createDocument({
        body: documentBody(words),
        documentStyle: {
          pageSize: {
            width: Math.max(240, container.clientWidth - 44),
            height: 640,
          },
          marginTop: 20,
          marginLeft: 16,
          marginRight: 16,
          marginBottom: 20,
        },
      });
      const read = () =>
        doc.getBody().dataStream.replace(/\r\n$/, "").replaceAll("\r", "\n");
      if (readerRef) readerRef.current = read;
      let last = read();
      // Univer only takes the focus from the page body.
      const drawn = univerAPI.addEvent(
        univerAPI.Event.LifeCycleChanged,
        ({ stage }) => {
          if (!focus || stage !== LifecycleStages.Rendered) return;
          release();
          doc.setSelection(last.length, last.length);
        },
      );
      // Typing, deleting, pasting, undo and redo all reach the document as
      // mutations; selection moves do not change the text.
      const changes = univerAPI.addEvent(
        univerAPI.Event.CommandExecuted,
        ({ type }) => {
          if (type !== CommandType.MUTATION) return;
          const text = read();
          if (text === last) return;
          last = text;
          changed(text);
        },
      );
      return () => {
        changes.dispose();
        drawn.dispose();
        if (readerRef) readerRef.current = null;
        queueMicrotask(() => univer.dispose());
      };
    };
    let dispose: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      dispose = mount();
    });
    return () => {
      cancelAnimationFrame(frame);
      dispose?.();
    };
  }, [words, readerRef, focus]);
  return (
    <div
      role="region"
      aria-label={label}
      className="h-64 w-full min-w-0 overflow-hidden rounded-lg border sm:h-80"
      ref={host}
    />
  );
}
