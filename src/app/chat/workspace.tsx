"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { ComposerLimits } from "@/profile/limits";
import type { Update } from "@/shared/contracts";
import type { Place } from "@/workspace/model";
import { workspaceOf } from "@/workspace/workspace";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { AppHeader } from "../app-header";
import { VoiceControl } from "../voice-control";
import { Account } from "./account";
import { ChatPanel } from "./chat-panel";
import { Composer } from "./composer";
import { tabOf, type DocumentContext } from "./documents";
import { ChatToggle, Location } from "./header";
import { api, checked, send } from "./network";
import { load, needsEvaluation, type Parts } from "./parts";
import {
  closeAll,
  closeTab,
  land,
  locks,
  openTabs,
  panes,
  reachable,
  reopen,
  scrollToPlace,
  selectTab,
  syncTabs,
  type Landing,
  urgentTab,
  type Tabs as TabState,
} from "./shell";
import type { Agent } from "./sides";
import {
  openingMessage,
  type ReferenceTender,
} from "@/tenders/reference-tenders";
import { Strip, type OpenTab } from "./strip";
import { Sidebar, useSidebar } from "./sidebar";
import { Tree } from "./tree";
import { turnsOf } from "./turns";
import { UrgentBell } from "./urgent-actions-panel";
import { urgentActionsOf } from "./urgent-actions-view";
import type { ActionResult } from "./urgent-results";
import { voiceContext } from "./voice-context";

const WORKING = "Trabajando";
const EVALUATE = "Evalúa si me conviene participar en esta licitación.";
const unchanging = () => () => {};
const useHydrated = () =>
  useSyncExternalStore(
    unchanging,
    () => true,
    () => false,
  );
// Same breakpoints as the phone and plan rules in shell.css.
const phone = "(max-width: 699px)";
function watchPhone(change: () => void) {
  const query = matchMedia(phone);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}
const useMobile = () =>
  useSyncExternalStore(
    watchPhone,
    () => matchMedia(phone).matches,
    () => false,
  );
const empty: Parts = {
  thread: {
    title: "",
    summary: "",
    messages: [],
    files: [],
    artifact: null,
    status: null,
    tender: null,
  },
  offer: null,
  technical: null,
};
// The parts the account read and the workspace derived from them, together,
// so each read derives once.
const derive = (agent: Agent, parts: Parts) => ({
  parts,
  workspace: workspaceOf({ agent, title: parts.thread.title, ...parts }),
  urgent: agent === "KAI" ? urgentActionsOf(parts.thread.tender) : null,
});

// Choosing a tender starts its evaluation once, in the open conversation.
function useInitialEvaluation(
  { offer, thread }: Parts,
  busy: boolean,
  submit: (data: FormData) => Promise<boolean>,
) {
  const started = useRef(false);
  const ready = !busy && needsEvaluation(offer, thread);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const data = new FormData();
    data.set("text", EVALUATE);
    void submit(data);
  });
}

// Starting from a registered tender sends the first message once, with every
// document of that tender already attached on the server.
function useReferenceStart(
  starter: ReferenceTender | null,
  busy: boolean,
  submit: (data: FormData) => Promise<boolean>,
) {
  const started = useRef(false);
  useEffect(() => {
    if (!starter || busy || started.current) return;
    started.current = true;
    const data = new FormData();
    data.set("text", openingMessage(starter));
    data.set("fromTender", starter.code);
    void submit(data);
  });
}

export function Workspace({
  accountKey,
  agent,
  limits,
  initial,
  id,
  supplier,
  starter = null,
}: {
  agent: Agent;
  accountKey: string;
  limits: ComposerLimits;
  // What the account read of the conversation; null for a new one.
  initial: Parts | null;
  id: string | null;
  supplier: boolean;
  // The registered tender a new conversation starts from, if any.
  starter?: ReferenceTender | null;
}) {
  const [data, setData] = useState(() => derive(agent, initial ?? empty));
  const { thread, offer } = data.parts;
  const { workspace, urgent } = data;
  const [reply, setReply] = useState("");
  const [activity, setActivity] = useState<string | null>(WORKING);
  const [error, setError] = useState("");
  const [tabs, setTabs] = useState(() => openTabs(workspace.documents));
  const [chat, setChat] = useState<boolean | null>(() =>
    thread.status === "running" ? true : null,
  );
  const [reading, setReading] = useState(false);
  const [landing, setLanding] = useState<Landing | null>(null);
  const sidebar = useSidebar(reading, () => setReading(false));
  const message = useRef<HTMLTextAreaElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const urgentHeading = useRef<HTMLHeadingElement>(null);
  const mobile = useMobile();
  const shown = panes({ open: !!tabs.selected, chat, reading, mobile });
  const [turns] = useState(() =>
    turnsOf(
      id,
      {
        create,
        send: (target, data, options) =>
          send(
            target,
            data,
            (event) => {
              if (event.type === "started")
                options?.admitted?.(event.messageId);
              if (options?.report && event.type === "failed")
                options.report(event.message, "turn");
              else update(event);
            },
            options?.progress,
          ),
        refresh,
        begin(stayInView) {
          setError("");
          setReply("");
          setActivity(WORKING);
          setReading(false);
          if (!stayInView) setChat(true);
        },
        fail: setError,
      },
      thread.status,
    ),
  );
  useEffect(() => turns.resume(), [turns]);
  const {
    conversation: current,
    pending,
    unsaved,
  } = useSyncExternalStore(turns.subscribe, turns.state, turns.state);
  const locked = locks({
    pending: pending !== null,
    dirty: unsaved,
    hydrated: useHydrated(),
  });
  // A turn's own refresh also clears its activity in the same commit.
  async function refreshData(target: string, settle?: () => void) {
    const next = derive(agent, await load(target, supplier));
    flushSync(() => {
      settle?.();
      setData(next);
      setTabs((prev) =>
        syncTabs(prev, next.workspace.documents, next.urgent !== null),
      );
    });
    return next;
  }
  async function refresh(target: string) {
    await refreshData(target, () => setActivity(null));
  }
  function update(e: Update) {
    if (e.type === "delta") setReply((prev) => prev + e.text);
    if (e.type === "activity") setActivity(e.label);
    if (e.type === "failed") setError(e.message);
  }
  async function create(): Promise<string> {
    const response = await checked(
      api.conversations.$post(
        {},
        {
          headers: { "X-Chat-Account": accountKey },
        },
      ),
    );
    const { id } = await response.json();
    window.history.replaceState(null, "", "/chat?id=" + id);
    return id;
  }
  function submitVoice(text: string, progress?: (label: string) => void) {
    const data = new FormData();
    data.set("text", text);
    return turns.submit(data, { progress });
  }
  const submit = async (data: FormData) => (await turns.submit(data)) !== null;
  useInitialEvaluation(data.parts, locked.composer, submit);
  useReferenceStart(starter, locked.composer, submit);
  // Opening a document on a phone leaves the conversation for it.
  function show(next: TabState) {
    setTabs(next);
    if (mobile) setChat(false);
  }
  // With no document left, the conversation takes the screen and the focus.
  function leave(next: TabState) {
    flushSync(() => setTabs(next));
    if (
      tabs.selected === urgentTab &&
      next.selected !== urgentTab &&
      bell.current
    ) {
      bell.current.focus();
      return;
    }
    if (!next.selected) message.current?.focus();
  }
  function openUrgent() {
    if (locked.tabs) return;
    sidebar.close();
    flushSync(() => show(selectTab(tabs, urgentTab)));
    urgentHeading.current?.focus();
  }
  function visit(place: Place) {
    if (!reachable(tabs, locked.tabs, place.document)) return;
    sidebar.close();
    flushSync(() => {
      setLanding((previous) => land(previous, place));
      show(selectTab(tabs, place.document));
    });
    scrollToPlace(place, (id) => document.getElementById(id));
  }
  async function requestKai(
    text: string,
    admitted: (messageId: string) => void,
  ): Promise<ActionResult> {
    const data = new FormData();
    data.set("text", text);
    let error =
      "No se pudo completar la solicitud a KAI. Revisa el borrador antes de volver a enviarla.";
    let admittedId: string | null = null;
    let failed = false;
    const delivered = await turns.submit(data, {
      stayInView: true,
      admitted: (messageId) => {
        admittedId = messageId;
        admitted(messageId);
      },
      report: (message, source) => {
        error = message;
        if (source === "turn") failed = true;
      },
    });
    if (delivered) return { kind: "kai", messageId: delivered.messageId };
    if (admittedId && !failed)
      return { kind: "requested", messageId: admittedId };
    return { kind: "error", message: error };
  }
  const context: DocumentContext = {
    id: current,
    thread,
    offer,
    busy: locked.navigation,
    turnPending: pending !== null,
    lock: turns.setUnsaved,
    refresh,
    requestReview: () => {
      const data = new FormData();
      data.set(
        "text",
        "Revisa la Oferta con el comité evaluador y la empresa.",
      );
      void turns.submit(data);
    },
    saveDocument: (artifact) =>
      setData((previous) => {
        const { parts } = previous;
        return derive(agent, {
          ...parts,
          thread: { ...parts.thread, artifact },
        });
      }),
    saveOffer: (saved) =>
      setData((prev) => derive(agent, { ...prev.parts, offer: saved })),
    workspace,
    visit,
    landing,
    urgent: urgent
      ? {
          ...urgent,
          heading: urgentHeading,
          requestKai,
          maxMessageChars: limits.maxMessageChars,
          refresh: async (target) =>
            (await refreshData(target)).urgent?.cards ?? [],
        }
      : undefined,
  };
  // A new conversation has no title yet; its agent names it.
  const title = workspace.short || agent;
  const reopenable = workspace.documents.length > 0;
  const back = () => show(reopen(tabs, workspace.documents, urgent !== null));
  const open: OpenTab[] = tabs.open.flatMap((tabId) => {
    const tab = tabOf(workspace, tabId);
    return tab ? [{ id: tabId, tab }] : [];
  });
  return (
    <div
      className="shell workspace"
      data-split={shown.split}
      data-chat-only={shown.chatOnly}
      onKeyDown={(e) => {
        if (e.key === "Escape" && reading) setReading(false);
      }}
    >
      <AppHeader
        start={
          <Location
            title={title}
            locked={locked.navigation}
            plan={sidebar.trigger}
            expanded={sidebar.open}
            togglePlan={sidebar.toggle}
          />
        }
      >
        {urgent && (
          <UrgentBell
            count={urgent.count}
            open={openUrgent}
            selected={tabs.selected === urgentTab}
            disabled={locked.tabs}
            button={bell}
          />
        )}
        <VoiceControl
          accountKey={accountKey}
          conversationId={current}
          context={voiceContext(current, workspace, data.parts)}
          agent={agent}
          disabled={locked.composer}
          submitVoice={submitVoice}
        />
        <ChatToggle
          shown={shown}
          reopenable={reopenable}
          reopen={back}
          disabled={tabs.selected === urgentTab && unsaved}
          setChat={(next) => {
            if (next) setReading(false);
            setChat(next);
          }}
        />
      </AppHeader>
      <div className="panes">
        <Sidebar state={sidebar} title={title}>
          <Tree
            activity={activity}
            working={pending !== null}
            workspace={workspace}
            selected={tabs.selected}
            disabled={locked.tabs}
            visit={visit}
            openView={(view) => {
              sidebar.close();
              show(selectTab(tabs, view));
            }}
          />
          <div className="sidebarFooter">
            <Account
              disabled={locked.navigation}
              summary={thread.summary}
              supplier={supplier}
            />
          </div>
        </Sidebar>
        <main className="document" hidden={!shown.main}>
          <Tabs
            value={tabs.selected ?? ""}
            onValueChange={(value) => setTabs(selectTab(tabs, value))}
            className="min-h-0 flex-1 gap-0"
          >
            <Strip
              open={open}
              selected={tabs.selected}
              locked={locked.tabs}
              reading={reading}
              close={(tabId) => leave(closeTab(tabs, tabId))}
              closeAll={() => leave(closeAll(tabs))}
              toggleReading={() => setReading(!reading)}
            />
            {open.map(({ id: tabId, tab }) => (
              <TabsContent key={tabId} value={tabId} className="view">
                {tab.framed ? (
                  <div className="page">{tab.render(context)}</div>
                ) : (
                  tab.render(context)
                )}
              </TabsContent>
            ))}
          </Tabs>
        </main>
        <ChatPanel
          agent={agent}
          shown={shown}
          mobile={mobile}
          hide={() => setChat(false)}
          thread={thread}
          pending={activity === null ? null : pending}
          activity={activity ?? WORKING}
          reply={reply}
          error={error}
          composer={
            <Composer
              ref={message}
              files={thread.files}
              agent={agent}
              limits={limits}
              disabled={locked.composer}
              submit={submit}
            />
          }
        />
      </div>
    </div>
  );
}
