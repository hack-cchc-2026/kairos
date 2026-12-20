import type { Thread } from "@/shared/contracts";
import { recover } from "./recovery";

export type PendingTurn =
  { kind: "sending"; text: string } | { kind: "recovering" } | null;

export type Delivered = { conversationId: string; messageId: string };

export type TurnState = {
  conversation: string | null;
  pending: PendingTurn;
  unsaved: boolean;
};

export type TurnPorts = {
  create: () => Promise<string>;
  send: (
    conversation: string,
    data: FormData,
    options?: TurnOptions,
  ) => Promise<string | null>;
  refresh: (conversation: string) => Promise<void>;
  begin: (stayInView: boolean) => void;
  fail: (message: string) => void;
};

type TurnOptions = {
  stayInView?: boolean;
  progress?: (label: string) => void;
  report?: (message: string, source: "turn" | "connection") => void;
  admitted?: (messageId: string) => void;
};

export function turnsOf(
  conversation: string | null,
  ports: TurnPorts,
  initialStatus: Thread["status"] = null,
) {
  let state: TurnState = {
    conversation,
    pending: initialStatus === "running" ? { kind: "recovering" } : null,
    unsaved: false,
  };
  const listeners = new Set<() => void>();
  function set(next: TurnState) {
    state = next;
    for (const listener of listeners) listener();
  }
  const busy = () => state.pending !== null || state.unsaved;
  async function open() {
    const id = state.conversation ?? (await ports.create());
    set({ ...state, conversation: id });
    return id;
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    state: () => state,
    resume() {
      if (state.pending?.kind !== "recovering" || !conversation) return;
      const leave = new AbortController();
      void recover(conversation, leave.signal, {
        refresh: ports.refresh,
        fail: ports.fail,
        done: () => set({ ...state, pending: null }),
      });
      return () => leave.abort();
    },
    setUnsaved(unsaved: boolean) {
      if (unsaved !== state.unsaved) set({ ...state, unsaved });
    },
    async submit(
      data: FormData,
      options?: TurnOptions,
    ): Promise<Delivered | null> {
      if (busy()) return null;
      set({
        ...state,
        pending: { kind: "sending", text: String(data.get("text")) },
      });
      ports.begin(options?.stayInView ?? false);
      data.set("requestId", crypto.randomUUID());
      try {
        const id = await open();
        const messageId = await ports.send(id, data, options);
        await ports.refresh(id);
        return messageId === null ? null : { conversationId: id, messageId };
      } catch (error) {
        if (options?.report) {
          options.report(
            error instanceof Error ? error.message : String(error),
            "connection",
          );
        } else {
          ports.fail(String(error));
        }
        return null;
      } finally {
        set({ ...state, pending: null });
      }
    },
  };
}
