import type { VoiceContext } from "@/shared/voice";
import { z } from "zod";
import type { AgentId } from "@/shared/agents";
import { realtimeGrant, scribeToken, spokenReply } from "@/shared/voice";
import { openVoiceDialog } from "./voice-progress";
import type { createVoiceAudio } from "./voice-audio";

export type VoiceProblem =
  | "access"
  | "account"
  | "conversation"
  | "unavailable"
  | "busy"
  | "occupied"
  | "unsupported"
  | "microphone"
  | "connection"
  | "turn"
  | "audio"
  | "timeout";

type Phase =
  | "idle"
  | "connecting"
  | "listening"
  | "monitoring"
  | "processing"
  | "speaking"
  | "paused";
export type Voice =
  { state: Phase } | { state: "failed"; problem: VoiceProblem };

const voiceReply = spokenReply.extend({ conversationId: z.uuid() });
const transcript = z.object({
  message_type: z.literal("committed_transcript"),
  text: z.string().trim().min(1),
});

export type VoiceReply = z.infer<typeof voiceReply>;
export type SubmitVoice = (
  text: string,
  progress?: (label: string) => void,
) => Promise<VoiceReply | null>;

export type CaptureCallbacks = {
  connected: () => void;
  activity: () => void;
  ready: () => void;
  committed: (event: { message_type?: string; text?: string }) => void;
  failed: (problem: VoiceProblem) => void;
};

type Capture = {
  mute: () => void;
  unmute: () => void;
  close: () => void;
};

export type Reservation = "acquired" | "occupied" | "unsupported";

type VoiceIO = {
  reserve: (signal: AbortSignal) => Promise<Reservation>;
  accountKey: string;
  conversationId: string | null;
  request: (url: string, init: RequestInit) => Promise<Response>;
  openRealtime: ReturnType<typeof createVoiceAudio>["openRealtime"];
  openCapture: (token: string, callbacks: CaptureCallbacks) => Capture;
  play: (audio: ArrayBuffer, signal: AbortSignal) => Promise<void>;
  dispose: () => void;
};

const refusals = new Map<number, VoiceProblem>([
  [401, "access"],
  [403, "access"],
  [404, "conversation"],
  [409, "account"],
  [429, "busy"],
  [503, "unavailable"],
]);

const access = z.union([realtimeGrant, scribeToken]);
type Grant = z.infer<typeof access> | { problem: VoiceProblem };

async function requestToken(
  { request, accountKey, conversationId }: VoiceIO,
  agent: AgentId,
  signal: AbortSignal,
): Promise<Grant> {
  const headers = {
    "X-Voice-Mode": "realtime",
    "X-Voice-Agent": agent,
    "X-Chat-Account": accountKey,
  };
  const response = await request("/api/voice/token", {
    method: "POST",
    headers:
      conversationId === null
        ? headers
        : { ...headers, "X-Voice-Conversation": conversationId },
    signal,
  });

  if (!response.ok) {
    return { problem: refusals.get(response.status) ?? "connection" };
  }

  return access.parse(await response.json());
}

async function reserveAndRequest(
  io: VoiceIO,
  agent: AgentId,
  signal: AbortSignal,
): Promise<Grant> {
  const result = await io.reserve(signal);
  if (result !== "acquired") return { problem: result };
  signal.throwIfAborted();
  return requestToken(io, agent, signal);
}

const connectLimit = 20_000;
const listenLimit = 30_000;
const sessionLimit = 600_000;

async function requestAudio(
  request: VoiceIO["request"],
  { conversationId, messageId }: VoiceReply,
  signal: AbortSignal,
) {
  const response = await request(
    "/api/conversations/" + conversationId + "/voice",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId }),
      signal,
    },
  );
  const mediaType = response.headers
    .get("Content-Type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (!response.ok || mediaType !== "audio/mpeg")
    throw new Error("Voice audio unavailable");

  const audio = await response.arrayBuffer();

  if (audio.byteLength === 0) throw new Error("Voice audio empty");

  return audio;
}

export function createVoiceSession(
  agent: AgentId,
  show: (voice: Voice) => void,
  submitVoice: SubmitVoice,
  io: VoiceIO,
) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let phase: Phase = "idle";
  let disabled = false;
  let context: VoiceContext | null = null;
  let dialog: ReturnType<typeof openVoiceDialog> | undefined;
  let listener: AbortController | undefined;
  let microphone: Capture | undefined;
  let listenDeadline: ReturnType<typeof setTimeout> | undefined;
  let sessionDeadline: ReturnType<typeof setTimeout> | undefined;

  function change(state: Phase) {
    phase = state;
    show({ state });
  }

  function closeCapture() {
    clearTimeout(listenDeadline);
    dialog = undefined;
    microphone = undefined;
    listener?.abort();
    listener = undefined;
  }

  function fail(problem: VoiceProblem) {
    if (signal.aborted) return;

    lifetime.abort();
    show({ state: "failed", problem });
  }

  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(sessionDeadline);
      closeCapture();
      io.dispose();
    },
    { once: true },
  );

  async function playReply(reply: VoiceReply) {
    const audio = await requestAudio(io.request, reply, signal);

    if (signal.aborted) return;

    change("speaking");
    await io.play(audio, signal);
  }

  async function runTurn(text: string) {
    let problem: VoiceProblem = "turn";

    try {
      const reply = voiceReply.safeParse(await submitVoice(text));

      if (signal.aborted) return;
      if (!reply.success) return fail("turn");

      problem = "audio";
      await playReply(reply.data);
      if (!signal.aborted) resumeListening();
    } catch {
      fail(problem);
    }
  }

  function accept(
    event: Parameters<CaptureCallbacks["committed"]>[0],
    capture: AbortSignal,
  ) {
    if (capture.aborted || phase !== "listening") return;

    const final = transcript.safeParse(event);
    if (!final.success) return;

    mute();
    change("processing");
    void runTurn(final.data.text);
  }

  function mute() {
    clearTimeout(listenDeadline);
    microphone?.mute();
  }

  function activity() {
    clearTimeout(listenDeadline);
    listenDeadline = setTimeout(() => fail("timeout"), listenLimit);
  }

  function listening() {
    change("listening");
    activity();
  }

  function connect(token: string, capture: AbortSignal, connected: () => void) {
    const input = io.openCapture(token, {
      connected,
      activity() {
        if (!capture.aborted && phase === "listening") activity();
      },
      ready() {
        if (capture.aborted || phase !== "connecting") return;

        connected();
        microphone = input;
        listening();
      },
      committed: (event) => accept(event, capture),
      failed(problem) {
        if (!capture.aborted) fail(problem);
      },
    });

    capture.addEventListener("abort", input.close, { once: true });
  }

  function connectGrant(
    grant: Grant,
    capture: AbortSignal,
    connected: () => void,
  ) {
    if ("problem" in grant) return fail(grant.problem);

    if ("signedUrl" in grant) {
      const call = openVoiceDialog(grant.signedUrl, capture, {
        open: io.openRealtime,
        request: io.request,
        submit: submitVoice,
        show: change,
        fail,
        ready() {
          connected();
          dialog = call;
          call.setContext(context);
        },
      });
    } else connect(grant.token, capture, connected);
  }

  async function listen(capture: AbortSignal) {
    const deadline = setTimeout(() => fail("connection"), connectLimit);
    const connected = () => clearTimeout(deadline);
    capture.addEventListener("abort", connected, { once: true });

    try {
      const grant = await reserveAndRequest(io, agent, capture);

      if (capture.aborted) return;
      connectGrant(grant, capture, connected);
    } catch {
      if (capture.aborted) return;
      fail("connection");
    }
  }

  function resumeListening() {
    if (disabled) {
      change("paused");
      return;
    }

    if (microphone) {
      microphone.unmute();
      listening();
      return;
    }

    listener = new AbortController();
    change("connecting");
    void listen(listener.signal);
  }

  function pauseListening() {
    if (phase === "connecting") closeCapture();
    else if (phase === "listening") mute();
    else return;

    change("paused");
  }

  return {
    start() {
      if (disabled || phase !== "idle" || signal.aborted) return;

      sessionDeadline = setTimeout(() => fail("timeout"), sessionLimit);
      resumeListening();
    },
    setContext(value: VoiceContext | null) {
      context = value;
      dialog?.setContext(value);
    },
    setDisabled(value: boolean) {
      disabled = value;

      if (signal.aborted) return;

      if (dialog) return dialog.setDisabled(disabled);
      if (disabled) pauseListening();
      else if (phase === "paused") resumeListening();
    },
    stop() {
      lifetime.abort();
      change("idle");
    },
  };
}
