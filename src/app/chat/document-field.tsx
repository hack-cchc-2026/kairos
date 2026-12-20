"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type Ref,
  type RefObject,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { UniverClause } from "./univer-load";

let editing: string | null = null;
const listeners = new Set<() => void>();
function edit(key: string | null) {
  editing = key;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const current = () => editing;
const closed = () => null;

function useOpenEditor(key: string, disabled: boolean | undefined) {
  const open = useSyncExternalStore(subscribe, current, closed) === key;
  useEffect(
    () => () => {
      if (editing === key) edit(null);
    },
    [key],
  );
  return open && !disabled;
}

// Univer's input sits outside React's events, so the field listens natively.
function listen<K extends keyof HTMLElementEventMap>(
  target: HTMLElement | null | undefined,
  type: K,
  listener: (event: HTMLElementEventMap[K]) => void,
) {
  if (!target) return;
  target.addEventListener(type, listener, true);
  return () => target.removeEventListener(type, listener, true);
}

// A form reset restores the text and closes the editor.
function useFormReset(root: RefObject<HTMLElement | null>, reset: () => void) {
  const restore = useEffectEvent(reset);
  useEffect(
    () => listen(root.current?.closest("form"), "reset", restore),
    [root],
  );
}

// Univer Docs keeps Tab inside the text, so Escape leaves the editor.
function useEscape(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  leave: () => void,
) {
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    leave();
  });
  useEffect(
    () => (open ? listen(root.current, "keydown", escape) : undefined),
    [root, open],
  );
}

function Saved({ id, text }: { id: string; text: string }) {
  return (
    <p
      id={id}
      className={cn(
        "whitespace-pre-wrap wrap-anywhere",
        !text && "text-muted-foreground",
      )}
    >
      {text || "Sin texto"}
    </p>
  );
}

function Carrier({
  name,
  value,
  disabled,
}: {
  name: string | undefined;
  value: string;
  disabled: boolean | undefined;
}) {
  if (!name) return null;
  return <input type="hidden" name={name} value={value} disabled={disabled} />;
}

function Toggle({
  ref,
  id,
  label,
  open,
  description,
  onClick,
}: {
  ref: Ref<HTMLButtonElement>;
  id: string;
  label: string;
  open: boolean;
  description: string;
  onClick: () => void;
}) {
  const [text, prefix] = open
    ? ["Cerrar editor", "Cerrar editor de "]
    : ["Editar", "Editar "];
  return (
    <Button
      ref={ref}
      id={id}
      type="button"
      variant="outline"
      className="min-h-11 justify-self-start"
      aria-label={prefix + label}
      aria-describedby={description}
      aria-expanded={open}
      onClick={onClick}
    >
      {text}
    </Button>
  );
}

function InlineSession({
  words,
  ...props
}: ComponentProps<typeof UniverClause>) {
  const [initial] = useState(words);
  return <UniverClause words={initial} {...props} />;
}

export function DocumentField({
  id,
  label,
  defaultValue,
  name,
  describedBy,
  disabled,
  required,
  onChange,
}: {
  id: string;
  label: string;
  defaultValue: string;
  name?: string;
  describedBy?: string;
  disabled?: boolean;
  required?: boolean;
  onChange?: (text: string) => void;
}) {
  const key = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(defaultValue);
  const open = useOpenEditor(key, disabled);
  const missing = required && draft.trim() === "";
  const description = [describedBy, key + "-text", key + "-missing"]
    .filter(Boolean)
    .join(" ");

  useFormReset(root, () => {
    setDraft(defaultValue);
    if (editing === key) edit(null);
  });
  useEscape(root, open, () => {
    edit(null);
    toggle.current?.focus();
  });
  function switchEditor() {
    if (open) return edit(null);
    edit(key);
  }

  return (
    <div ref={root} className="grid min-w-0 gap-2">
      <Carrier name={name} value={draft} disabled={disabled} />
      {open ? (
        <>
          <InlineSession
            words={draft}
            label={label}
            releaseFocus={() => toggle.current?.blur()}
            onChange={(text) => {
              setDraft(text);
              onChange?.(text);
            }}
          />
          <p className="text-sm text-muted-foreground">
            Pulsa Esc para cerrar el editor.
          </p>
        </>
      ) : (
        <Saved id={key + "-text"} text={draft} />
      )}
      {missing && (
        <p id={key + "-missing"} className="text-sm text-destructive">
          Escribe el texto antes de guardar.
        </p>
      )}
      {!disabled && (
        <Toggle
          ref={toggle}
          id={id}
          label={label}
          open={open}
          description={description}
          onClick={switchEditor}
        />
      )}
    </div>
  );
}
