"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { PaperclipIcon, ArrowUpIcon } from "lucide-react";
import { client } from "@/lib/auth-client";
import type { ComposerLimits } from "@/profile/limits";
import type { Artifact, Thread, Update } from "@/shared/contracts";
import {
  InputGroup,
  InputGroupTextarea,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import {
  Sheet,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetContent,
} from "@/components/ui/sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { MemoryDialog } from "./memory-dialog";
import { Messages, FileLabel } from "./thread";
import { api, checked, send } from "./network";

function Navigation({
  disabled,
  summary,
}: {
  disabled: boolean;
  summary: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<{ id: string; title: string }[]>([]);
  async function list(open: boolean) {
    if (open) setItems(await (await checked(api.conversations.$get())).json());
  }
  async function out() {
    await client.signOut();
    router.replace("/");
    router.refresh();
  }
  return (
    <header className="flex items-center justify-between gap-2">
      <Sheet onOpenChange={list}>
        <SheetTrigger asChild>
          <Button disabled={disabled} variant="outline">
            Conversaciones
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Conversaciones</SheetTitle>
          </SheetHeader>
          <MemoryDialog summary={summary} />
          {items.map((item) => (
            <Button
              key={item.id}
              asChild
              variant="ghost"
              className="justify-start"
            >
              <a href={"/chat?id=" + item.id}>
                <span className="truncate">{item.title}</span>
              </a>
            </Button>
          ))}
        </SheetContent>
      </Sheet>
      <Button
        disabled={disabled}
        variant="ghost"
        onClick={() => router.push("/chat?new=" + Date.now())}
      >
        Nuevo chat
      </Button>
      <Button variant="link" disabled={disabled} onClick={out}>
        Salir
      </Button>
    </header>
  );
}

function Composer({
  limits,
  disabled,
  submit,
}: {
  disabled: boolean;
  limits: ComposerLimits;
  submit: (data: FormData) => Promise<boolean>;
}) {
  const ref = useRef<HTMLInputElement>(null);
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
      <InputGroup>
        <InputGroupTextarea
          required
          disabled={disabled}
          name="text"
          aria-label="Mensaje"
          placeholder="Escribí un mensaje"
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
            onChange={(e) =>
              setNames(Array.from(e.target.files ?? [], (f) => f.name))
            }
          />
          <InputGroupButton
            aria-label="Adjuntar archivos"
            size="icon-sm"
            disabled={disabled}
            onClick={() => ref.current?.click()}
          >
            <PaperclipIcon />
          </InputGroupButton>
          <span className="text-xs text-muted-foreground">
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
function Editor({
  base,
  id,
  refresh,
  lock,
}: {
  base: Artifact;
  id: string;
  refresh: () => Promise<void>;
  lock: (value: boolean) => void;
}) {
  const [draft, change] = useState(base);
  const [error, setError] = useState("");
  function edit(value: Artifact) {
    lock(true);
    change(value);
  }
  async function save() {
    try {
      await checked(
        api.conversations[":id"].artifacts[":documentId"].revisions.$post({
          param: { id, documentId: draft.documentId },
          json: {
            title: draft.title,
            body: draft.body,
            baseRevision: base.revision,
          },
        }),
      );
      await refresh();
      lock(false);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <Input
        aria-label="Título"
        value={draft.title}
        onChange={(e) => edit({ ...draft, title: e.target.value })}
      />
      <Textarea
        className="flex-1 field-sizing-fixed"
        aria-label="Contenido"
        value={draft.body}
        onChange={(e) => edit({ ...draft, body: e.target.value })}
      />
      {error && (
        <Alert>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save}>Guardar</Button>
        <Button
          variant="outline"
          onClick={() => {
            change(base);
            lock(false);
          }}
        >
          Descartar
        </Button>
        <Button variant="ghost" asChild>
          <a
            href={
              "data:text/plain;charset=utf-8," + encodeURIComponent(draft.body)
            }
            download="borrador.txt"
          >
            Descargar TXT
          </a>
        </Button>
      </div>
    </div>
  );
}
const empty: Thread = {
  summary: "",
  messages: [],
  files: [],
  artifact: null,
  status: null,
};
export function Workspace({
  limits,
  initial,
  id,
  demo,
}: {
  limits: ComposerLimits;
  initial: Thread | null;
  id: string | null;
  demo: boolean;
}) {
  const [current, setCurrent] = useState(id);
  const [thread, setThread] = useState(initial ?? empty);
  const [pending, setPending] = useState("");
  const [reply, setReply] = useState("");
  const [activity, setActivity] = useState("");
  const [error, setError] = useState("");
  const [dirty, lock] = useState(false);
  async function refresh(target: string) {
    setThread(
      await (
        await checked(api.conversations[":id"].$get({ param: { id: target } }))
      ).json(),
    );
  }
  function update(e: Update) {
    if (e.type === "delta") setReply((prev) => prev + e.text);
    if (e.type === "activity") setActivity(e.label);
    if (e.type === "failed") setError(e.message);
  }
  async function create(): Promise<string> {
    const { id } = await (await checked(api.conversations.$post())).json();
    setCurrent(id);
    window.history.replaceState(null, "", "/chat?id=" + id);
    return id;
  }
  async function submit(data: FormData) {
    setError("");
    setReply("");
    setActivity("Trabajando");
    setPending(String(data.get("text")));
    data.set("requestId", crypto.randomUUID());
    try {
      const target = current ?? (await create());
      await send(target, data, update);
      await refresh(target);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setPending("");
    }
  }
  return (
    <main className="mx-auto flex h-dvh max-w-3xl flex-col gap-4 p-4">
      <Navigation summary={thread.summary} disabled={dirty || !!pending} />
      {demo && (
        <p className="text-center text-sm text-muted-foreground">
          Modo de prueba · respuestas simuladas
        </p>
      )}
      <Tabs defaultValue="chat" className="min-h-0 flex-1">
        {thread.artifact && (
          <TabsList>
            <TabsTrigger disabled={dirty} value="chat">
              Conversación
            </TabsTrigger>
            <TabsTrigger disabled={!!pending} value="draft">
              Borrador
            </TabsTrigger>
          </TabsList>
        )}
        <TabsContent value="chat" className="flex min-h-0 flex-col gap-3">
          <Messages
            thread={thread}
            pending={pending}
            activity={activity}
            reply={reply}
          />
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Composer limits={limits} disabled={!!pending} submit={submit} />
        </TabsContent>
        {thread.artifact && current && (
          <TabsContent value="draft" className="min-h-0">
            <Editor
              key={thread.artifact.revision}
              base={thread.artifact}
              id={current}
              lock={lock}
              refresh={() => refresh(current)}
            />
          </TabsContent>
        )}
      </Tabs>
    </main>
  );
}
