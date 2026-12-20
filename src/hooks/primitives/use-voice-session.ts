import type { VoiceContext } from "@/shared/voice";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { agents, AgentId } from "@/shared/agents";
import { createVoiceAudio } from "./voice-audio";
import { hear } from "./use-bob-waveform";
import {
  createVoiceSession,
  type Reservation,
  type SubmitVoice,
  type Voice,
} from "./voice-session";

type AgentName = (typeof agents)[AgentId]["name"];
type Session = {
  call: ReturnType<typeof createVoiceSession>;
  meter: ReturnType<typeof createVoiceAudio>["meter"];
};

const silence = new Uint8Array();
const silentMeter = {
  getInputVolume: () => 0,
  getInputByteFrequencyData: () => silence,
  getOutputVolume: () => 0,
  getOutputByteFrequencyData: () => silence,
};

function reserveMicrophone(signal: AbortSignal): Promise<Reservation> {
  if (!navigator.locks) return Promise.resolve("unsupported");

  return new Promise((resolve) => {
    void navigator.locks
      .request("chat-microphone", { ifAvailable: true }, (lock) => {
        if (!lock || signal.aborted) {
          resolve("occupied");
          return;
        }
        resolve("acquired");
        // The browser holds the lock until this callback's promise settles.
        return new Promise<void>((release) => {
          signal.addEventListener("abort", () => release(), { once: true });
        });
      })
      .catch(() => resolve("unsupported"));
  });
}

export function useVoiceSession(
  name: AgentName,
  disabled: boolean,
  submitVoice: SubmitVoice,
  accountKey: string,
  conversationId: string | null,
  context: VoiceContext | null,
) {
  const agent = name === "KAI" ? "kai" : "bob";
  const [voice, setVoice] = useState<Voice>({ state: "idle" });
  const session = useRef<Session | null>(null);
  const submit = useRef(submitVoice);

  const end = useCallback(() => {
    session.current?.call.stop();
    session.current = null;
  }, []);

  useLayoutEffect(() => {
    function stopWhenHidden() {
      if (document.visibilityState !== "visible") end();
    }
    document.addEventListener("visibilitychange", stopWhenHidden);
    addEventListener("pagehide", end);

    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      removeEventListener("pagehide", end);
      end();
    };
  }, [agent, end]);

  useLayoutEffect(() => {
    submit.current = submitVoice;
    session.current?.call.setDisabled(disabled);
  }, [disabled, submitVoice]);

  useLayoutEffect(() => {
    session.current?.call.setContext(context);
  }, [context]);

  function start() {
    if (disabled || session.current || document.visibilityState !== "visible")
      return;

    try {
      const { openRealtime, openCapture, play, dispose, meter } =
        createVoiceAudio();
      const call = createVoiceSession(
        agent,
        (next) => {
          if (next.state === "failed") session.current = null;
          setVoice(next);
        },
        (text, progress) => submit.current(text, progress),
        {
          accountKey,
          conversationId,
          reserve: reserveMicrophone,
          request: (url, init) => fetch(url, init),
          openRealtime,
          openCapture,
          play,
          dispose,
        },
      );

      call.setContext(context);
      session.current = { call, meter };
      call.start();
    } catch {
      setVoice({ state: "failed", problem: "audio" });
    }
  }

  const speaking = voice.state === "speaking";
  const listen = useCallback(() => {
    return hear(session.current?.meter ?? silentMeter, speaking);
  }, [speaking]);

  return { voice, start, end, listen };
}
