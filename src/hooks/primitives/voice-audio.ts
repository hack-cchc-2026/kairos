import { CommitStrategy, RealtimeEvents, Scribe } from "@elevenlabs/react";
import { z } from "zod";
import { openRealtime, type RealtimeCallbacks } from "./realtime-audio";
import type { CaptureCallbacks, VoiceProblem } from "./voice-session";

const scribeError = z.object({ message_type: z.string() });
const partial = z.object({ text: z.string().trim().min(1) });
const busy = new Set(["rate_limited", "quota_exceeded", "resource_exhausted"]);

function scribeProblem(
  code: string,
  opened: boolean,
  recording: boolean,
): VoiceProblem {
  if (busy.has(code)) return "busy";
  if (code === "error" && opened && !recording) return "microphone";

  return "connection";
}

export function openScribe(token: string, callbacks: CaptureCallbacks) {
  const connection = Scribe.connect({
    token,
    modelId: "scribe_v2_realtime",
    languageCode: "es",
    commitStrategy: CommitStrategy.VAD,
    microphone: { echoCancellation: true, noiseSuppression: true },
  });
  let opened = false;
  let recording = false;

  connection.on(RealtimeEvents.OPEN, () => {
    opened = true;
    callbacks.connected();
  });
  connection.on(RealtimeEvents.AUDIO_STARTED, () => {
    recording = true;
    callbacks.ready();
  });
  connection.on(RealtimeEvents.PARTIAL_TRANSCRIPT, (event) => {
    if (partial.safeParse(event).success) callbacks.activity();
  });
  connection.on(RealtimeEvents.COMMITTED_TRANSCRIPT, callbacks.committed);
  connection.on(RealtimeEvents.ERROR, (event) => {
    const code = scribeError.safeParse(event).data?.message_type ?? "error";

    if (code !== "insufficient_audio_activity") {
      callbacks.failed(scribeProblem(code, opened, recording));
    }
  });
  connection.on(RealtimeEvents.CLOSE, () => callbacks.failed("connection"));

  return {
    mute: () => connection.mute(),
    unmute: () => connection.unmute(),
    close: () => connection.close(),
  };
}

const playbackTailMs = 250;

function playSource(source: AudioBufferSourceNode, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let tail: ReturnType<typeof setTimeout> | undefined;

    function release() {
      clearTimeout(tail);
      source.onended = null;
      source.disconnect();
      signal.removeEventListener("abort", release);
      resolve();
    }

    source.onended = () => {
      source.onended = null;
      tail = setTimeout(release, playbackTailMs);
    };
    signal.addEventListener("abort", release, { once: true });

    try {
      source.start();
    } catch (error) {
      reject(error);
      release();
    }
  });
}

export function createVoiceAudio() {
  const context = new AudioContext({ latencyHint: "interactive" });
  const ready = context.resume().then(
    () => true,
    () => false,
  );
  const analyser = context.createAnalyser();
  analyser.connect(context.destination);
  const frequency = new Uint8Array(analyser.frequencyBinCount);
  const waveform = new Uint8Array(analyser.fftSize);
  const silence = new Uint8Array();
  const pulseMs = 500;
  let pulseUntil = 0;

  function getOutputVolume() {
    analyser.getByteTimeDomainData(waveform);
    let peak = 0;

    for (const byte of waveform) peak = Math.max(peak, Math.abs(byte - 128));

    return peak / 128;
  }

  function pulse<Callbacks extends { activity: () => void }>(
    callbacks: Callbacks,
  ): Callbacks {
    return {
      ...callbacks,
      activity() {
        pulseUntil = performance.now() + pulseMs;
        callbacks.activity();
      },
    };
  }

  function quiet<Session extends { mute: () => void; close: () => void }>(
    session: Session,
  ): Session {
    return {
      ...session,
      mute() {
        pulseUntil = 0;
        session.mute();
      },
      close() {
        pulseUntil = 0;
        session.close();
      },
    };
  }

  return {
    openCapture: (token: string, callbacks: CaptureCallbacks) =>
      quiet(openScribe(token, pulse(callbacks))),
    openRealtime: (signedUrl: string, callbacks: RealtimeCallbacks) =>
      quiet(openRealtime(context, analyser, signedUrl, pulse(callbacks))),
    meter: {
      getInputVolume: () =>
        Math.max(0, (pulseUntil - performance.now()) / pulseMs),
      getInputByteFrequencyData: () => silence,
      getOutputVolume,
      getOutputByteFrequencyData() {
        analyser.getByteFrequencyData(frequency);
        return frequency;
      },
    },
    async play(bytes: ArrayBuffer, signal: AbortSignal) {
      const resumed = await ready;

      if (signal.aborted) return;
      if (!resumed) throw new Error("Voice playback unavailable");

      const buffer = await context.decodeAudioData(bytes);

      if (signal.aborted) return;

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser);
      await playSource(source, signal);
    },
    dispose() {
      void context.close().catch(() => undefined);
    },
  };
}
