import type { Ref } from "react";
import {
  ArrowLeftIcon,
  FilesIcon,
  MessagesSquareIcon,
  PanelLeftIcon,
  PanelRightCloseIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Panes } from "./shell";

// The start of the header, from a new conversation on: the plan, the way back
// to the home list and the conversation's short title.
export function Location({
  title,
  locked,
  plan,
  expanded,
  togglePlan,
}: {
  title: string;
  locked: boolean;
  expanded: boolean;
  plan: Ref<HTMLButtonElement>;
  togglePlan: () => void;
}) {
  const back = "Volver a mis licitaciones";
  return (
    <>
      <Button
        ref={plan}
        variant="ghost"
        size="icon"
        aria-label="Plan y documentos"
        aria-expanded={expanded}
        title={expanded ? "Ocultar menú" : "Mostrar menú"}
        onClick={togglePlan}
      >
        <PanelLeftIcon />
      </Button>
      {locked ? (
        <Button variant="ghost" size="icon" disabled aria-label={back}>
          <ArrowLeftIcon />
        </Button>
      ) : (
        <Button asChild variant="ghost" size="icon">
          <a href="/chat" aria-label={back} title="Mis licitaciones">
            <ArrowLeftIcon />
          </a>
        </Button>
      )}
      <h1 className="short">{title}</h1>
    </>
  );
}

// Hides or shows the conversation beside a document, or reopens a document
// when the conversation is alone.
export function ChatToggle({
  shown,
  reopenable,
  reopen,
  setChat,
  disabled,
}: {
  shown: Panes;
  reopenable: boolean;
  reopen: () => void;
  setChat: (chat: boolean) => void;
  disabled: boolean;
}) {
  if (shown.chatOnly)
    return (
      reopenable && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Volver a abrir documento"
          title="Volver a abrir documento"
          onClick={reopen}
          disabled={disabled}
        >
          <FilesIcon />
        </Button>
      )
    );
  const label = shown.chat ? "Ocultar conversación" : "Mostrar conversación";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => setChat(!shown.chat)}
      disabled={disabled}
    >
      {shown.chat ? <PanelRightCloseIcon /> : <MessagesSquareIcon />}
    </Button>
  );
}
