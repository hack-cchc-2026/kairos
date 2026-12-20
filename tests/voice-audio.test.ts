import { afterEach, expect, it, vi } from "vitest";
import { createVoiceAudio, openScribe } from "@/hooks/primitives/voice-audio";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function scribeSocket(connect = openScribe) {
  const sockets: Socket[] = [];
  class Socket extends EventTarget {
    static OPEN = 1;
    readyState = 0;
    close = vi.fn();

    constructor(readonly url: string) {
      super();
      sockets.push(this);
    }

    receive(data: { message_type: string; text?: string; error?: string }) {
      this.dispatchEvent(
        new MessageEvent("message", { data: JSON.stringify(data) }),
      );
    }
  }

  const callbacks = {
    connected: vi.fn(),
    activity: vi.fn(),
    ready: vi.fn(),
    committed: vi.fn(),
    failed: vi.fn(),
  };
  vi.stubGlobal("WebSocket", Socket);
  const { close } = connect("test-token", callbacks);

  return { socket: sockets[0], callbacks, close };
}

it("opens Scribe with Spanish VAD and forwards only committed transcripts", () => {
  const { socket, callbacks, close } = scribeSocket();
  const url = new URL(socket.url);
  expect(url.origin + url.pathname).toBe(
    "wss://api.elevenlabs.io/v1/speech-to-text/realtime",
  );
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    model_id: "scribe_v2_realtime",
    token: "test-token",
    commit_strategy: "vad",
    language_code: "es",
  });

  socket.receive({ message_type: "partial_transcript", text: " " });
  socket.receive({ message_type: "partial_transcript" });
  expect(callbacks.activity).not.toHaveBeenCalled();
  socket.receive({ message_type: "partial_transcript", text: "Hola" });
  expect(callbacks.activity).toHaveBeenCalledOnce();
  expect(callbacks.committed).not.toHaveBeenCalled();
  socket.receive({ message_type: "committed_transcript", text: "Hola Bob" });
  expect(callbacks.committed).toHaveBeenCalledWith({
    message_type: "committed_transcript",
    text: "Hola Bob",
  });
  close();
  expect(socket.close).toHaveBeenCalledOnce();
});

it("reports provider limits and keeps listening through insufficient speech", () => {
  const { socket, callbacks, close } = scribeSocket();
  socket.receive({
    message_type: "insufficient_audio_activity",
    error: "Silence",
  });
  expect(callbacks.failed).not.toHaveBeenCalled();
  socket.receive({ message_type: "rate_limited", error: "Rate limited" });
  socket.receive({
    message_type: "transcriber_error",
    error: "Transient error",
  });
  expect(callbacks.failed.mock.calls).toEqual([["busy"], ["connection"]]);
  close();
});

function browserAudio() {
  const buffer = { duration: 2 };
  class Source {
    buffer: { duration: number } | null = null;
    onended: (() => void) | null = null;
    start = vi.fn();
    connect = vi.fn();
    disconnect = vi.fn();
  }

  const source = new Source();
  const context = {
    destination: {},
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createAnalyser: () => ({
      frequencyBinCount: 2,
      fftSize: 4,
      connect: () => {},
      getByteFrequencyData: (data: Uint8Array) => data.set([30, 40]),
      getByteTimeDomainData: (data: Uint8Array) =>
        data.set([128, 192, 128, 64]),
    }),
    decodeAudioData: vi.fn(async () => buffer),
    createBufferSource: () => source,
  };
  vi.stubGlobal("AudioContext", function () {
    return context;
  });

  return { context, source, buffer };
}

it("pulses the waveform from speech activity without a second microphone", () => {
  vi.useFakeTimers();
  browserAudio();
  const audio = createVoiceAudio();
  const { socket, close } = scribeSocket(audio.openCapture);
  expect(audio.meter.getInputVolume()).toBe(0);
  socket.receive({ message_type: "partial_transcript", text: "Hola" });
  expect(audio.meter.getInputVolume()).toBeGreaterThan(0);
  vi.advanceTimersByTime(1000);
  expect(audio.meter.getInputVolume()).toBe(0);
  socket.receive({ message_type: "partial_transcript", text: "Hola Bob" });
  close();
  expect(audio.meter.getInputVolume()).toBe(0);
  audio.dispose();
});

it("plays the returned bytes and waits for the speaker tail before allowing capture", async () => {
  vi.useFakeTimers();
  const { context, source, buffer } = browserAudio();
  const audio = createVoiceAudio();
  const received = Uint8Array.of(255, 251, 64).buffer;
  const finished = vi.fn();
  const playing = audio
    .play(received, new AbortController().signal)
    .then(finished);
  await vi.advanceTimersByTimeAsync(0);

  expect(context.decodeAudioData).toHaveBeenCalledWith(received);
  expect(source.buffer).toBe(buffer);
  expect(source.start).toHaveBeenCalledOnce();
  expect(audio.meter.getOutputVolume()).toBe(0.5);
  expect(audio.meter.getOutputByteFrequencyData()).toEqual(
    Uint8Array.of(30, 40),
  );

  source.onended?.();
  await vi.advanceTimersByTimeAsync(249);
  expect(finished).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await playing;
  expect(source.disconnect).toHaveBeenCalledOnce();
  context.close.mockRejectedValueOnce(new DOMException("Already closed"));
  audio.dispose();
  expect(context.close).toHaveBeenCalledOnce();
});

it("disconnects a reply on cancel and skips decoding after an earlier cancel", async () => {
  const { context, source } = browserAudio();
  const audio = createVoiceAudio();
  const received = Uint8Array.of(255, 251, 64).buffer;
  await audio.play(received, AbortSignal.abort());
  expect(context.decodeAudioData).not.toHaveBeenCalled();

  const cancel = new AbortController();
  const playing = audio.play(received, cancel.signal);
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledOnce());
  cancel.abort();
  await playing;
  expect(source.disconnect).toHaveBeenCalledOnce();
  audio.dispose();
});
