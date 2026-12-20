import { expect, type Page, type Route } from "@playwright/test";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../src/server/db";
import { messages } from "../src/server/schema";

export const fakeMicrophone = {
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
  permissions: ["microphone"],
};

export const roles = [
  { role: "Proveedor", agent: "Bob" },
  { role: "Comprador", agent: "KAI" },
] as const;

export const testToken = "scribe-test-token";

const scribeHost = "api.elevenlabs.io";
const scribePath = "/v1/speech-to-text/realtime";

const frameSeconds = 1152 / 44_100;

function silentMp3(frames: number) {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0xc4]);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

export function clip(seconds: number) {
  const frames = Math.round(seconds / frameSeconds);
  return { body: silentMp3(frames), seconds: frames * frameSeconds };
}

export type Clip = ReturnType<typeof clip>;

const audioChunk = z.object({
  message_type: z.literal("input_audio_chunk"),
  audio_base_64: z.string().min(1),
});

type ScribeMessage =
  | { message_type: "partial_transcript"; text: string }
  | { message_type: "committed_transcript"; text: string }
  | { message_type: "committed_transcript_with_timestamps"; text: string }
  | { message_type: "auth_error"; error: string };

type ScribeSocket = {
  url: URL;
  chunks: number;
  closed: boolean;
  send: (message: ScribeMessage) => void;
  close: () => Promise<void>;
};

type TokenRequest = { method: string; agent: string; body: string | null };

type SpeechRequest = {
  conversationId: string;
  method: string;
  body: string | null;
};

type Voice = {
  tokens: TokenRequest[];
  speech: SpeechRequest[];
  sockets: ScribeSocket[];
  foreign: string[];
};

type Options = {
  token?: (route: Route) => Promise<void>;
  speech?: Clip[] | ((route: Route) => Promise<void>);
};

const speechPath = /^\/api\/conversations\/([^/]+)\/voice$/;

export async function fakeVoice(page: Page, options: Options = {}) {
  const app = new URL(appUrl()).host;
  const voice: Voice = { tokens: [], speech: [], sockets: [], foreign: [] };

  await page.route(
    (url) => url.host !== app,
    (route) => {
      voice.foreign.push(route.request().url());
      return route.abort();
    },
  );
  await page.route("**/api/voice/token", (route) => {
    const request = route.request();
    voice.tokens.push({
      method: request.method(),
      agent: request.headers()["x-voice-agent"] ?? "",
      body: request.postData(),
    });
    return options.token
      ? options.token(route)
      : route.fulfill({ json: { token: testToken } });
  });
  await page.route(
    (url) => speechPath.test(url.pathname),
    (route) => {
      const request = route.request();
      voice.speech.push({
        conversationId:
          speechPath.exec(new URL(request.url()).pathname)?.[1] ?? "",
        method: request.method(),
        body: request.postData(),
      });
      const answer = options.speech ?? [clip(1)];
      if (!Array.isArray(answer)) return answer(route);
      const spoken = answer[voice.speech.length - 1] ?? clip(1);
      return route.fulfill({
        contentType: "audio/mpeg",
        body: spoken.body,
      });
    },
  );
  await page.routeWebSocket(
    (url) => url.host !== app,
    (ws) => {
      const url = new URL(ws.url());
      if (url.host !== scribeHost || url.pathname !== scribePath) {
        voice.foreign.push(url.href);
        return ws.close();
      }
      const socket: ScribeSocket = {
        url,
        chunks: 0,
        closed: false,
        send: (message) => {
          if (!socket.closed) ws.send(JSON.stringify(message));
        },
        close: async () => {
          socket.closed = true;
          await ws.close({ code: 1011, reason: "Scribe test failure" });
        },
      };
      voice.sockets.push(socket);
      ws.onMessage((data) => {
        if (audioChunk.safeParse(JSON.parse(data.toString())).success)
          socket.chunks += 1;
      });
      ws.onClose(() => {
        socket.closed = true;
      });
      ws.send(
        JSON.stringify({
          message_type: "session_started",
          session_id: "local",
          config: {
            model_id: url.searchParams.get("model_id"),
            language_code: url.searchParams.get("language_code"),
            vad_commit_strategy: "vad",
          },
        }),
      );
    },
  );
  return voice;
}

function appUrl() {
  return process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
}

export function listening(voice: Voice) {
  return voice.sockets.find((socket) => !socket.closed && socket.chunks > 0);
}

export async function waitUntilListening(voice: Voice) {
  await expect.poll(() => listening(voice) !== undefined).toBe(true);
  const socket = listening(voice);
  if (!socket) throw new Error("No Scribe socket is listening.");
  return socket;
}

export function say(voice: Voice, text: string) {
  const socket = listening(voice);
  if (!socket) return;
  const words = text.split(" ");
  for (let count = 1; count < words.length; count++)
    socket.send({
      message_type: "partial_transcript",
      text: words.slice(0, count).join(" "),
    });
  socket.send({ message_type: "committed_transcript", text });
  socket.send({ message_type: "committed_transcript_with_timestamps", text });
}

const probe = z.object({
  microphones: z.number(),
  stopped: z.number(),
  playback: z.array(
    z.object({ seconds: z.number(), ended: z.boolean(), muted: z.boolean() }),
  ),
});

export type Probe = z.infer<typeof probe>;

export async function watchAudio(page: Page) {
  await page.addInitScript(() => {
    const state: Probe = { microphones: 0, stopped: 0, playback: [] };
    const publish = () => {
      document.documentElement.dataset.voiceProbe = JSON.stringify(state);
    };
    let microphone: MediaStreamTrack | undefined;
    const record = (seconds: number) => {
      const entry = {
        seconds,
        ended: false,
        muted: microphone?.enabled === false,
      };
      state.playback.push(entry);
      publish();
      return entry;
    };
    const sources = new WeakMap<HTMLMediaElement, string>();
    const watch = (element: HTMLMediaElement) => {
      if (sources.get(element) === element.src) return;
      sources.set(element, element.src);
      const duration = () =>
        Number.isFinite(element.duration) ? element.duration : 0;
      const entry = record(duration());
      const measure = () => {
        entry.seconds = duration();
        publish();
      };
      element.addEventListener("durationchange", measure);
      element.addEventListener(
        "ended",
        () => {
          entry.ended = true;
          publish();
        },
        { once: true },
      );
    };

    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      watch(this);
      return play.call(this);
    };
    document.addEventListener(
      "play",
      () => {
        for (const element of document.querySelectorAll("audio"))
          if (!element.paused) watch(element);
      },
      true,
    );

    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const entry = record(this.buffer?.duration ?? 0);
      this.addEventListener(
        "ended",
        () => {
          entry.ended = true;
          publish();
        },
        { once: true },
      );
      return start.apply(this, args);
    };

    const getUserMedia = MediaDevices.prototype.getUserMedia;
    MediaDevices.prototype.getUserMedia = async function (constraints) {
      const stream = await getUserMedia.call(this, constraints);
      [microphone] = stream.getAudioTracks();
      state.microphones += stream.getAudioTracks().length;
      publish();
      return stream;
    };
    const stop = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function () {
      if (this.kind === "audio" && this.readyState === "live") {
        state.stopped += 1;
        publish();
      }
      return stop.call(this);
    };
  });
}

export async function readProbe(page: Page): Promise<Probe> {
  const raw = await page.locator("html").getAttribute("data-voice-probe");
  return probe.parse(
    JSON.parse(raw ?? '{"microphones":0,"stopped":0,"playback":[]}'),
  );
}

export function played(probe: Probe, spoken: Clip) {
  return probe.playback.find(
    (entry) => Math.abs(entry.seconds - spoken.seconds) < 0.15,
  );
}

export async function thread(conversationId: string) {
  return db
    .select({ id: messages.id, role: messages.role, text: messages.text })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.position));
}

const chooseTender =
  "Elige una licitación en «Licitaciones publicadas» para que la evalúe. Sin tu elección no evalúo ninguna.";

export const demoReply = (agent: "Bob" | "KAI", text: string) =>
  agent + " · Modo de prueba · " + (agent === "Bob" ? chooseTender : text);

const miniEvent = z.object({ type: z.string(), text: z.string().default("") });

export async function fakeMini(page: Page) {
  const contexts: string[] = [];
  const messages: string[] = [];
  let send: (event: object) => void;
  let id = 0;
  await page.route("**/api/voice/token", (route) => {
    expect(route.request().headers()["x-voice-mode"]).toBe("realtime");
    return route.fulfill({
      json: {
        signedUrl:
          "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_bob&conversation_signature=test",
      },
    });
  });
  await page.routeWebSocket(
    (url) => url.host === scribeHost,
    (ws) => {
      send = (event: object) => {
        ws.send(JSON.stringify(event));
      };
      ws.onMessage((data) => {
        const event = miniEvent.safeParse(JSON.parse(data.toString())).data;
        if (!event) return;
        if (event.type === "conversation_initiation_client_data") {
          send({
            type: "conversation_initiation_metadata",
            conversation_initiation_metadata_event: {
              conversation_id: "conv_test",
              agent_output_audio_format: "pcm_24000",
              user_input_audio_format: "pcm_16000",
            },
          });
        }
        if (event.type === "contextual_update") contexts.push(event.text);
        if (event.type === "user_message") messages.push(event.text);
      });
    },
  );
  return {
    contexts,
    messages,
    say(text: string) {
      send({
        type: "user_transcript",
        user_transcription_event: { user_transcript: text, event_id: ++id },
      });
    },
    speak() {
      send({
        type: "audio",
        audio_event: {
          audio_base_64: Buffer.alloc(24000).toString("base64"),
          event_id: ++id,
        },
      });
    },
  };
}
