"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  CirclePlusIcon,
  CopyPlusIcon,
  FileTextIcon,
  XIcon,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import type {
  ReferenceChoice,
  ReferenceCode,
} from "@/tenders/reference-tenders";
import { api, checked } from "./network";

// The address that opens a conversation holding every document of the tender.
export const startFrom = (code: ReferenceCode) =>
  "/chat?new=" + Date.now() + "&from=" + code;

// What the buyer picks first. Starting from nothing is closed in this demo.
export function Choices({ existing }: { existing: () => void }) {
  return (
    <div className="grid gap-3">
      <Button
        type="button"
        variant="outline"
        disabled
        className="h-auto justify-start gap-3 bg-muted px-4 py-3 text-left text-muted-foreground"
      >
        <CirclePlusIcon aria-hidden />
        <span className="grid gap-0.5 whitespace-normal">
          <span>Crear nueva licitación</span>
          <span className="text-xs font-normal">
            No disponible en esta demo
          </span>
        </span>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-auto justify-start gap-3 px-4 py-3 text-left"
        onClick={existing}
      >
        <CopyPlusIcon aria-hidden />
        <span className="grid gap-0.5 whitespace-normal">
          <span>Crear a partir de existente</span>
          <span className="text-xs font-normal text-muted-foreground">
            KAI toma como base los documentos de una licitación ya registrada
          </span>
        </span>
      </Button>
    </div>
  );
}

const documentsOf = (count: number) =>
  count === 1 ? "1 documento" : count + " documentos";

// The tenders already registered, one button each.
export function Registered({
  tenders,
  choose,
}: {
  tenders: ReferenceChoice[] | null;
  choose: (code: ReferenceCode) => void;
}) {
  if (tenders === null)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Buscando licitaciones registradas…
      </p>
    );
  if (tenders.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        Aún no hay licitaciones registradas en tu cuenta.
      </p>
    );
  return (
    <ul className="grid gap-3" aria-label="Licitaciones registradas">
      {tenders.map(({ code, title, documents }) => (
        <li key={code}>
          <Button
            type="button"
            variant="outline"
            className="h-auto w-full justify-start gap-3 px-4 py-3 text-left"
            onClick={() => choose(code)}
          >
            <FileTextIcon aria-hidden />
            <span className="grid gap-0.5 whitespace-normal">
              <span>{title}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {code} · {documentsOf(documents.length)}
              </span>
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

async function loadRegistered(): Promise<ReferenceChoice[]> {
  const response = await checked(
    api["reference-tenders"].$get({}, { init: { cache: "no-store" } }),
  );
  return response.json();
}

type Step = "choose" | "existing";

export function NewTenderDialog({ label }: { label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("choose");
  const [tenders, setTenders] = useState<ReferenceChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  function back() {
    setStep("choose");
    setTenders(null);
    setFailed(false);
  }
  function change(next: boolean) {
    setOpen(next);
    if (!next) back();
  }
  async function existing() {
    setStep("existing");
    setFailed(false);
    try {
      setTenders(await loadRegistered());
    } catch {
      setFailed(true);
    }
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <SidebarMenuButton className="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground">
          <CirclePlusIcon />
          <span>{label}</span>
        </SidebarMenuButton>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader className="max-[700px]:pr-10">
          <DialogTitle>
            {step === "choose"
              ? "Nueva licitación"
              : "Licitaciones registradas"}
          </DialogTitle>
          <DialogDescription>
            {step === "choose"
              ? "Elige cómo quieres partir."
              : "Elige la licitación que KAI tomará como base."}
          </DialogDescription>
        </DialogHeader>
        {step === "choose" ? (
          <Choices existing={existing} />
        ) : (
          <div className="grid gap-4">
            {failed ? (
              <Alert variant="destructive">
                <AlertDescription>
                  No se pudieron cargar las licitaciones. Vuelve a intentarlo.
                </AlertDescription>
              </Alert>
            ) : (
              <Registered
                tenders={tenders}
                choose={(code) => {
                  change(false);
                  router.push(startFrom(code));
                }}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              className="justify-self-start max-[700px]:min-h-11"
              onClick={back}
            >
              <ArrowLeftIcon aria-hidden />
              Volver
            </Button>
          </div>
        )}
        <DialogClose asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2 max-[700px]:size-11"
            aria-label="Cerrar"
          >
            <XIcon aria-hidden />
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
