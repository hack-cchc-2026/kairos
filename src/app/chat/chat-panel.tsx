import type { ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import type { Thread } from "@/shared/contracts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Messages } from "./thread";
import type { Panes } from "./shell";
import type { PendingTurn } from "./turns";
import type { Agent } from "./sides";

// The conversation beside the documents, or alone when none is open.
export function ChatPanel({
  agent,
  shown,
  mobile,
  hide,
  thread,
  pending,
  activity,
  reply,
  error,
  composer,
}: {
  agent: Agent;
  shown: Panes;
  mobile: boolean;
  hide: () => void;
  thread: Thread;
  pending: PendingTurn;
  activity: string;
  reply: string;
  error: string;
  composer: ReactNode;
}) {
  return (
    <aside
      className="chat"
      hidden={!shown.chat}
      aria-label={`Conversación con ${agent}`}
    >
      {mobile && !shown.chatOnly && (
        <Button
          variant="ghost"
          size="icon"
          className="ml-2 mt-1"
          aria-label="Volver al documento"
          title="Volver al documento"
          onClick={hide}
        >
          <ArrowLeftIcon />
        </Button>
      )}
      <section className="log" aria-label="Conversación">
        <Messages
          agent={agent}
          thread={thread}
          pending={pending}
          activity={activity}
          reply={reply}
        />
      </section>
      {error && (
        <Alert variant="destructive" className="mx-4 w-auto">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <footer>{composer}</footer>
    </aside>
  );
}
