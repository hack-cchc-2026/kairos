import {
  createConnection,
  setSetupStrategy,
} from "@elevenlabs/client/internal";
import type { InputController, OutputController } from "@elevenlabs/react";
import { afterEach, expect, it, vi } from "vitest";
import { createVoiceAudio } from "@/hooks/primitives/voice-audio";
import { FakeContext, pcm } from "./fake-audio";

const signedUrl =
  "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_1&conversation_signature=sig";

type ServerEvent = { type: string } & Record<string, unknown>;

class Socket extends EventTarget {
  static OPEN = 1;
  readyState = 0;
  sent: unknown[] = [];
  closed = false;

  constructor(readonly url: string) {
    super();
    sockets.push(this);
  }

  send(data: string) {
    const parsed: unknown = JSON.parse(data);
    this.sent.push(parsed);
  }

  close(code = 1000) {
    if (this.closed) return;

    this.closed = true;
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason: "" }));
  }

  open(format = "pcm_24000") {
    this.readyState = 1;
    this.dispatchEvent(new Event("open"));
    this.receive({
      type: "conversation_initiation_metadata",
      conversation_initiation_metadata_event: {
        conversation_id: "conversation_1",
        agent_output_audio_format: format,
        user_input_audio_format: "pcm_16000",
      },
    });
  }

  receive(event: ServerEvent) {
    this.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(event) }),
    );
  }
}

let sockets: Socket[] = [];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function microphone() {
  let muted = false;
  const input: InputController = {
    close: async () => {},
    setDevice: async () => {},
    setMuted: async (value) => {
      muted = value;
    },
    isMuted: () => muted,
    getAnalyser: () => undefined,
    getVolume: () => 0,
    getByteFrequencyData: () => {},
  };
  return input;
}

function sdkSpeaker() {
  let volume = 1;
  const output: OutputController & { volume: () => number } = {
    close: async () => {},
    setDevice: async () => {},
    setVolume: (value) => {
      volume = value;
    },
    interrupt: () => {},
    getAnalyser: () => undefined,
    getVolume: () => volume,
    getByteFrequencyData: () => {},
    volume: () => volume,
  };
  return output;
}

function call(grant: Promise<void> = Promise.resolve()) {
  vi.useFakeTimers();
  sockets = [];
  const context = new FakeContext();
  vi.stubGlobal("AudioContext", function () {
    return context;
  });
  vi.stubGlobal("WebSocket", Socket);
  const input = microphone();
  const output = sdkSpeaker();
  setSetupStrategy(async (options) => {
    await grant;
    const connection = await createConnection(options);
    return {
      connection,
      input,
      output,
      playbackEventTarget: null,
      detach: async () => {},
    };
  });

  const callbacks = {
    ready: vi.fn(),
    failed: vi.fn(),
    transcript: vi.fn(),
    speaking: vi.fn(),
    activity: vi.fn(),
  };
  const audio = createVoiceAudio();
  const session = audio.openRealtime(signedUrl, callbacks);

  return { audio, session, callbacks, context, input, output };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

async function connected() {
  const opened = call();
  await settle();
  sockets[0].open();
  await settle();
  return { ...opened, socket: sockets[0] };
}

it("joins the signed conversation with the SDK's own speaker silent and steers it over the socket", async () => {
  const { session, callbacks, output, socket } = await connected();

  expect(socket.url.startsWith(`${signedUrl}&source=`)).toBe(true);
  expect(callbacks.ready).toHaveBeenCalledOnce();
  expect(output.volume()).toBe(0);

  session.context("[Estado del chat] KAI está buscando proveedores");
  session.message("Necesito sillas");
  session.active();

  expect(socket.sent).toEqual(
    expect.arrayContaining([
      {
        type: "contextual_update",
        text: "[Estado del chat] KAI está buscando proveedores",
      },
      { type: "user_message", text: "Necesito sillas" },
      { type: "user_activity" },
    ]),
  );

  session.close();
  await settle();
  expect(socket.closed).toBe(true);
  expect(callbacks.failed).not.toHaveBeenCalled();
});

it("forwards only what the buyer finally said", async () => {
  const { callbacks, socket } = await connected();

  socket.receive({
    type: "agent_response",
    agent_response_event: { agent_response: "Hola", event_id: 1 },
  });
  socket.receive({
    type: "user_transcript",
    user_transcription_event: { user_transcript: "  ", event_id: 2 },
  });
  socket.receive({
    type: "user_transcript",
    user_transcription_event: {
      user_transcript: "[Estado del chat] Respuesta lista",
      event_id: 3,
    },
  });
  socket.receive({
    type: "user_transcript",
    user_transcription_event: {
      user_transcript: " Necesito 20 sillas ",
      event_id: 4,
    },
  });

  expect(callbacks.transcript.mock.calls).toEqual([["Necesito 20 sillas", 4]]);
});

it("plays the agent through the page's audio and keeps the turn through a short pause", async () => {
  const { audio, callbacks, context, socket } = await connected();

  socket.receive({
    type: "audio",
    audio_event: { audio_base_64: pcm(100, 0.5), event_id: 1 },
  });

  expect(callbacks.speaking.mock.calls).toEqual([[true]]);
  expect(audio.meter.getOutputVolume()).toBeGreaterThan(0.4);
  expect(context.listen(100)).toEqual(Array<number>(100).fill(0.5));
  expect(audio.meter.getOutputVolume()).toBe(0);

  context.listen(1);
  await vi.advanceTimersByTimeAsync(299);
  expect(callbacks.speaking.mock.calls).toEqual([[true]]);
  await vi.advanceTimersByTimeAsync(1);
  expect(callbacks.speaking.mock.calls).toEqual([[true], [false]]);
});

it("fades the agent out when the buyer interrupts and drops the rest of that reply", async () => {
  const { callbacks, context, socket } = await connected();

  socket.receive({
    type: "audio",
    audio_event: { audio_base_64: pcm(2000, 0.5), event_id: 1 },
  });
  context.listen(100);
  socket.receive({ type: "interruption", interruption_event: { event_id: 2 } });
  socket.receive({
    type: "audio",
    audio_event: { audio_base_64: pcm(500, 0.5), event_id: 1 },
  });
  const tail = context.listen(400);

  expect(tail[0]).toBe(0.5);
  expect(tail.slice(351)).toEqual(Array<number>(49).fill(0));
  expect(callbacks.speaking.mock.calls).toEqual([[true], [false]]);
});

it("reports and pulses the meter only while the buyer is speaking", async () => {
  const { audio, callbacks, socket } = await connected();

  socket.receive({ type: "vad_score", vad_score_event: { vad_score: 0.4 } });
  expect(callbacks.activity).not.toHaveBeenCalled();
  expect(audio.meter.getInputVolume()).toBe(0);

  socket.receive({ type: "vad_score", vad_score_event: { vad_score: 0.9 } });
  expect(callbacks.activity).toHaveBeenCalledOnce();
  expect(audio.meter.getInputVolume()).toBeGreaterThan(0);
});

it("mutes the SDK microphone, including a mute requested while connecting", async () => {
  const { session, input } = call();
  session.mute();
  await settle();
  sockets[0].open();
  await settle();

  expect(input.isMuted()).toBe(true);
  session.unmute();
  await settle();
  expect(input.isMuted()).toBe(false);
  session.mute();
  await settle();
  expect(input.isMuted()).toBe(true);
});

it("reports a refused microphone without opening a conversation", async () => {
  const { callbacks } = call(
    Promise.reject(new DOMException("Denied", "NotAllowedError")),
  );
  await settle();

  expect(callbacks.failed.mock.calls).toEqual([["microphone"]]);
  expect(sockets).toEqual([]);
});

it("reports a conversation the server refuses to start as a connection problem", async () => {
  const { callbacks } = call();
  await settle();
  sockets[0].close(1008);
  await settle();

  expect(callbacks.failed.mock.calls).toEqual([["connection"]]);
  expect(callbacks.ready).not.toHaveBeenCalled();
});

it("reports a dropped connection once and goes quiet afterwards", async () => {
  const { callbacks, socket } = await connected();

  socket.close(1006);
  await settle();
  socket.receive({
    type: "user_transcript",
    user_transcription_event: { user_transcript: "Hola", event_id: 9 },
  });

  expect(callbacks.failed.mock.calls).toEqual([["connection"]]);
  expect(callbacks.transcript).not.toHaveBeenCalled();
});

it("refuses an agent that does not speak 24 kHz PCM", async () => {
  const { callbacks } = call();
  await settle();
  sockets[0].open("ulaw_8000");
  await settle();

  expect(callbacks.ready).not.toHaveBeenCalled();
  expect(callbacks.failed.mock.calls).toEqual([["connection"]]);
  expect(sockets[0].closed).toBe(true);
});

it("ends a conversation whose microphone grant arrives after hangup", async () => {
  let grant = () => {};
  const { session, callbacks } = call(
    new Promise<void>((resolve) => {
      grant = resolve;
    }),
  );
  await settle();
  session.close();
  grant();
  await settle();
  sockets[0].open();
  await settle();

  expect(sockets[0].closed).toBe(true);
  expect(callbacks.ready).not.toHaveBeenCalled();
  expect(callbacks.failed).not.toHaveBeenCalled();
  expect(callbacks.speaking).not.toHaveBeenCalled();
});
