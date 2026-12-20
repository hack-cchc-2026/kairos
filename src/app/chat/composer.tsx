"use client";
import { useRef, useState, type Ref } from "react";
import { PaperclipIcon, ArrowUpIcon } from "lucide-react";
import type { ComposerLimits } from "@/profile/limits";
import {
  InputGroup,
  InputGroupTextarea,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import { FileLabel } from "./thread";
import type { Thread } from "@/shared/contracts";

function OriginalPicker({
  ref,
  files,
  disabled,
  onPick,
}: {
  ref: Ref<HTMLSelectElement>;
  files: Thread["files"];
  disabled: boolean;
  onPick: () => void;
}) {
  const options = files.flatMap(({ originalId, name }, index) =>
    originalId
      ? [
          <option key={originalId} value={originalId}>
            {index + 1} · {name}
          </option>,
        ]
      : [],
  );
  if (!options.length) return null;
  return (
    <select
      ref={ref}
      name="originalId"
      aria-label="Volver a procesar"
      defaultValue=""
      disabled={disabled}
      onChange={onPick}
      className="min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm"
    >
      <option value="">Volver a procesar un original…</option>
      {options}
    </select>
  );
}

export function Composer({
  ref: field,
  files,
  agent,
  limits,
  disabled,
  submit,
}: {
  ref?: Ref<HTMLTextAreaElement>;
  agent: string;
  files: Thread["files"];
  disabled: boolean;
  limits: ComposerLimits;
  submit: (data: FormData) => Promise<boolean>;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const original = useRef<HTMLSelectElement>(null);
  const [names, setNames] = useState<string[]>([]);
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const body = new FormData(form);
        if (!names.length) body.delete("files");
        if (await submit(body)) {
          form.reset();
          setNames([]);
        }
      }}
    >
      {names.map((name, i) => (
        <FileLabel key={i} name={name} />
      ))}
      <OriginalPicker
        ref={original}
        files={files}
        disabled={disabled}
        onPick={() => {
          if (ref.current) ref.current.value = "";
          setNames([]);
        }}
      />
      <InputGroup>
        <InputGroupTextarea
          ref={field}
          required
          disabled={disabled}
          name="text"
          aria-label="Mensaje"
          placeholder={"Escribe un mensaje a " + agent + "…"}
          maxLength={limits.maxMessageChars}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <InputGroupAddon align="block-end">
          <input
            ref={ref}
            hidden
            name="files"
            type="file"
            accept=".pdf,.txt"
            multiple
            onChange={(e) => {
              if (original.current) original.current.value = "";
              setNames(Array.from(e.target.files ?? [], (f) => f.name));
            }}
          />
          <InputGroupButton
            aria-label="Adjuntar archivos"
            size="icon-sm"
            disabled={disabled}
            onClick={() => ref.current?.click()}
          >
            <PaperclipIcon />
          </InputGroupButton>
          <span className="text-xs text-quiet">
            PDF o TXT · hasta {limits.maxFiles} de {limits.maxFileMiB} MiB
          </span>
          <InputGroupButton
            className="ml-auto"
            variant="default"
            size="icon-sm"
            aria-label="Enviar"
            type="submit"
            disabled={disabled}
          >
            <ArrowUpIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
