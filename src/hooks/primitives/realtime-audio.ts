import {
  VoiceConversation,
  type AudioAlignmentEvent,
  type Conversation,
} from "@elevenlabs/react";
import { createBobPlayback } from "./bob-playback";
import type { VoiceProblem } from "./voice-session";
import { createTurnIndicator } from "./voice-turn";

export type RealtimeCallbacks = {
  ready: () => void;
  failed: (problem: VoiceProblem) => void;
  transcript: (text: string, eventId: number) => void;
  speaking: (active: boolean) => void;
  activity: () => void;
};

const voiced = 0.7;
const chatState = "[Estado del chat]";
const deviceDenials = new Set([
  "NotAllowedError",
  "NotFoundError",
  "NotReadableError",
  "SecurityError",
]);

function problemOf(cause: unknown): VoiceProblem {
  return cause instanceof DOMException && deviceDenials.has(cause.name)
    ? "microphone"
    : "connection";
}

export function openRealtime(
  context: AudioContext,
  output: AudioNode,
  signedUrl: string,
  callbacks: RealtimeCallbacks,
) {
  let open = true;
  let speaking = false;
  let interrupted = false;
  let alignment: AudioAlignmentEvent | undefined;
  let session: Conversation | undefined;
  const pending: ((session: Conversation) => void)[] = [];

  const turn = createTurnIndicator((active) => {
    if (!open || active === speaking) return;

    speaking = active;
    callbacks.speaking(active);
  });
  const playback = createBobPlayback(
    context,
    (active) => {
      if (active) interrupted = false;
      if (interrupted) turn.onInterruption();
      else turn.onModeChange({ mode: active ? "speaking" : "listening" });
    },
    output,
  );

  function end(conversation: Conversation) {
    void conversation.endSession().catch(() => undefined);
  }

  function close() {
    if (!open) return;

    open = false;
    turn.onDisconnect();
    playback.stop();

    if (session) end(session);
  }

  function fail(problem: VoiceProblem) {
    if (!open) return;

    close();
    callbacks.failed(problem);
  }

  function steer(send: (session: Conversation) => void) {
    if (!open) return;
    if (session) send(session);
    else pending.push(send);
  }

  function adopt(conversation: Conversation) {
    session = conversation;
    conversation.setVolume({ volume: 0 });

    if (!open) return end(conversation);

    for (const send of pending.splice(0)) send(conversation);
  }

  void VoiceConversation.startSession({
    signedUrl,
    connectionType: "websocket",
    onConversationCreated: adopt,
    onConversationMetadata({ agent_output_audio_format }) {
      if (agent_output_audio_format !== "pcm_24000") fail("connection");
      else if (open) callbacks.ready();
    },
    onIncomingEvent() {
      alignment = undefined;
    },
    onAudioAlignment(value) {
      alignment = value;
    },
    onAudio(base64) {
      if (open) playback.enqueue(base64, alignment);
    },
    onInterruption() {
      if (!open) return;

      interrupted = true;
      playback.interrupt();
    },
    onVadScore({ vadScore }) {
      if (open && vadScore >= voiced) callbacks.activity();
    },
    onMessage({ role, message, event_id }) {
      const text = message.trim();

      if (open && role === "user" && text && !text.startsWith(chatState)) {
        callbacks.transcript(text, event_id);
      }
    },
    onDisconnect: () => fail("connection"),
    onError: (_message, cause) => fail(problemOf(cause)),
  }).catch((cause: unknown) => fail(problemOf(cause)));

  return {
    close,
    mute: () => steer((conversation) => conversation.setMicMuted(true)),
    unmute: () => steer((conversation) => conversation.setMicMuted(false)),
    context: (text: string) =>
      steer((conversation) => conversation.sendContextualUpdate(text)),
    message: (text: string) =>
      steer((conversation) => conversation.sendUserMessage(text)),
    active: () => steer((conversation) => conversation.sendUserActivity()),
  };
}
