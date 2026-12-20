"use client";

import { api, checked } from "./network";
import { useState } from "react";
import { BrainIcon } from "lucide-react";
import { memorySettings, type MemorySettings } from "@/shared/contracts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
} from "@/components/ui/field";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

function Summary({ text }: { text: string }) {
  if (!text) return null;
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-medium">Resumen de esta conversación</h3>
      <p className="text-sm text-muted-foreground">
        Estos extractos solo se usan en este chat.
      </p>
      <p className="whitespace-pre-wrap wrap-anywhere text-sm">
        {text
          .replace(/^user: /gm, "Vos: ")
          .replace(/^assistant: /gm, "Agente: ")}
      </p>
    </section>
  );
}

async function loadMemory() {
  const response = await checked(
    api.memory.$get({}, { init: { cache: "no-store" } }),
  );
  return memorySettings.parse(await response.json());
}

function MemoryForm({
  initial,
  close,
}: {
  initial: MemorySettings;
  close: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!memorySettings.safeParse(value).success) {
      setError("Escribí una preferencia o desactivá la memoria.");
      return;
    }
    setBusy(true);
    try {
      await checked(api.memory.$post({ json: value }));
      close();
    } catch {
      setError("No se pudo guardar. Volvé a intentar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form action={save} className="grid gap-5">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="notes">Preferencias</FieldLabel>
          <Textarea
            id="notes"
            placeholder="Por ejemplo, usá el sistema métrico."
            maxLength={2000}
            disabled={busy}
            value={value.notes}
            onChange={(e) => setValue({ ...value, notes: e.target.value })}
          />
          <FieldDescription>
            Hasta 2.000 caracteres. Evitá incluir datos sensibles.
          </FieldDescription>
        </Field>
        <Field orientation="horizontal">
          <Switch
            id="share-memory"
            checked={value.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => setValue({ ...value, enabled })}
          />
          <FieldLabel htmlFor="share-memory">
            Usar en todos mis chats
          </FieldLabel>
        </Field>
        <FieldDescription>
          Si desactivás esta opción, tus preferencias quedan guardadas. Para
          eliminarlas, elegí «Borrar memoria» y después «Guardar memoria». Los
          mensajes anteriores se conservan.
        </FieldDescription>
      </FieldGroup>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setValue({ enabled: false, notes: "" });
            setError("");
          }}
        >
          Borrar memoria
        </Button>
        <Button type="submit" disabled={busy}>
          Guardar memoria
        </Button>
      </DialogFooter>
    </form>
  );
}
export function MemoryDialog({ summary }: { summary: string }) {
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState<MemorySettings>();
  const [failed, setFailed] = useState(false);
  async function show(next: boolean) {
    setOpen(next);
    if (!next) return;
    setInitial(undefined);
    setFailed(false);
    try {
      setInitial(await loadMemory());
    } catch {
      setFailed(true);
    }
  }
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger asChild>
        <SidebarMenuButton>
          <BrainIcon />
          <span>Memoria</span>
        </SidebarMenuButton>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Memoria</DialogTitle>
          <DialogDescription>
            Solo vos podés agregar preferencias. Al activar la memoria, el
            agente las envía al modelo en los próximos turnos de tu cuenta. El
            modo de prueba solo las guarda.
          </DialogDescription>
        </DialogHeader>
        {failed && (
          <Alert>
            <AlertDescription>
              No se pudo cargar la memoria. Cerrá y volvé a abrir.
            </AlertDescription>
          </Alert>
        )}
        {initial && (
          <MemoryForm initial={initial} close={() => setOpen(false)} />
        )}
        <Summary text={summary} />
      </DialogContent>
    </Dialog>
  );
}
