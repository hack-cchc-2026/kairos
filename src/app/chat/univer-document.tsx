"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import {
  RichTextEditingMutation,
  UniverDocsCorePreset,
} from "@univerjs/preset-docs-core";
import spanish from "@univerjs/preset-docs-core/locales/es-ES";
import {
  createUniver,
  LocaleType,
  type IDocumentBody,
} from "@univerjs/presets";
import "@univerjs/preset-docs-core/lib/index.css";
import type { UniverBody } from "@/shared/univer";

export type DocumentReader = RefObject<(() => IDocumentBody) | null>;

const unsupported = Object.fromEntries(
  [
    "doc.menu.table",
    "doc.command.horizontal-line",
    "docs.operation.open-page-setting",
  ].map((id) => [id, { hidden: true }]),
);

function subscribeTheme(change: () => void) {
  const observer = new MutationObserver(change);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const useDark = () =>
  useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );

export default function UniverDocument({
  document: body,
  readerRef,
  label = "Editor del Borrador",
  readOnly,
  onEdit,
}: {
  document: UniverBody;
  readerRef: DocumentReader;
  label?: string;
  readOnly?: boolean;
  onEdit: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const dark = useDark();
  const opensDark = useEffectEvent(() => dark);
  const theme = useRef<((dark: boolean) => void) | null>(null);
  const edited = useEffectEvent(onEdit);
  useEffect(() => theme.current?.(dark), [dark]);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const mount = () => {
      const { univer, univerAPI } = createUniver({
        locale: LocaleType.ES_ES,
        locales: { [LocaleType.ES_ES]: spanish },
        darkMode: opensDark(),
        presets: [
          UniverDocsCorePreset({
            container,
            header: true,
            toolbar: !readOnly,
            footer: false,
            contextMenu: !readOnly,
            disableAutoFocus: true,
            menu: unsupported,
          }),
        ],
      });
      const doc = univerAPI.createDocument({
        body: structuredClone(body),
        documentStyle: {
          pageSize: {
            width: Math.max(240, container.clientWidth - 32),
            height: 1100,
          },
          marginTop: 32,
          marginBottom: 32,
          marginLeft: 16,
          marginRight: 16,
        },
      });
      if (readOnly)
        void doc
          .getPermission()
          .setReadOnly()
          .catch(() => setFailed(true));
      const changes = univerAPI.addEvent(
        univerAPI.Event.CommandExecuted,
        (command) => {
          if (!readOnly && command.id === RichTextEditingMutation.id) edited();
        },
      );
      readerRef.current = () => doc.getBody();
      theme.current = (value) => univerAPI.toggleDarkMode(value);
      return () => {
        readerRef.current = null;
        theme.current = null;
        changes.dispose();
        // Univer unmounts its own React root, which React refuses mid-commit.
        queueMicrotask(() => univer.dispose());
      };
    };
    let dispose: (() => void) | undefined;
    const visible = new ResizeObserver(() => {
      if (!container.clientWidth || !container.clientHeight) return;
      visible.disconnect();
      dispose = mount();
    });
    visible.observe(container);
    return () => {
      visible.disconnect();
      dispose?.();
    };
  }, [body, readerRef, readOnly]);
  if (failed)
    return <p role="alert">No se pudo abrir la copia en modo de lectura.</p>;
  return (
    <div
      role="region"
      aria-label={label}
      className="size-full min-h-0 min-w-0 overflow-hidden"
      ref={host}
    />
  );
}
