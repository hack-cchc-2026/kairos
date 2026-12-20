import type { RealtimeCallbacks } from "@/hooks/primitives/realtime-audio";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createVoiceSession,
  type CaptureCallbacks,
  type Voice,
  type VoiceReply,
  type SubmitVoice,
} from "@/hooks/primitives/voice-session";

const reply = {
  conversationId: "9b5b17be-0dd7-4bc9-a12b-d08c463b25f1",
  messageId: "9b5b17be-0dd7-4bc9-a12b-d08c463b25f2",
};
const audio = new Uint8Array([1, 2, 3]);
const audioUrl = "/api/conversations/" + reply.conversationId + "/voice";

function fixture(
  agent: "kai" | "bob" = "kai",
  conversationId: string | null = null,
) {
  let voice: Voice = { state: "idle" };
  let settle: ((result: VoiceReply | null) => void) | undefined;
  let finish = () => {};
  const captures: CaptureCallbacks[] = [];
  const calls: RealtimeCallbacks[] = [];
  const channel = {
    context: vi.fn<(text: string) => void>(),
    message: vi.fn<(text: string) => void>(),
    active: vi.fn(),
    close: vi.fn(),
    mute: vi.fn(),
    unmute: vi.fn(),
  };
  const closeCapture = vi.fn();
  const mute = vi.fn();
  const unmute = vi.fn();
  const dispose = vi.fn();
  const reserve = vi.fn<
    (signal: AbortSignal) => Promise<"acquired" | "occupied" | "unsupported">
  >(async () => "acquired");
  const token = vi.fn(() => Response.json({ token: "temporary-token" }));
  const speak = vi.fn(
    () => new Response(audio, { headers: { "Content-Type": "audio/mpeg" } }),
  );
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async (url) => (url === "/api/voice/token" ? token() : speak()),
  );
  const submitVoice = vi.fn<SubmitVoice>(
    () =>
      new Promise<VoiceReply | null>((resolve) => {
        settle = resolve;
      }),
  );
  const play = vi.fn<
    (bytes: ArrayBuffer, signal: AbortSignal) => Promise<void>
  >(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );

  const session = createVoiceSession(
    agent,
    (next) => {
      voice = next;
    },
    submitVoice,
    {
      accountKey: "current-account",
      conversationId,
      reserve,
      request,
      openRealtime: (_url, callbacks) => {
        calls.push(callbacks);
        return channel;
      },
      openCapture: (_token, callbacks) => {
        captures.push(callbacks);
        return { close: closeCapture, mute, unmute };
      },
      play,
      dispose,
    },
  );

  return {
    session,
    captures,
    calls,
    channel,
    reserve,
    request,
    token,
    speak,
    play,
    submitVoice,
    closeCapture,
    mute,
    unmute,
    dispose,
    voice: () => voice,
    resolve: (result: VoiceReply | null) => settle?.(result),
    finish: () => finish(),
  };
}

type Fixture = ReturnType<typeof fixture>;

async function begin(f: Fixture) {
  f.session.start();
  await vi.waitFor(() => expect(f.captures).toHaveLength(1));
  f.captures[0].ready();
}

afterEach(() => vi.useRealTimers());

describe("voice session", () => {
  it.each(["kai", "bob"] as const)(
    "requests a bodyless token for %s on explicit start",
    async (agent) => {
      const f = fixture(agent);
      expect(f.request).not.toHaveBeenCalled();

      await begin(f);
      expect(f.request).toHaveBeenCalledWith("/api/voice/token", {
        method: "POST",
        headers: {
          "X-Voice-Agent": agent,
          "X-Voice-Mode": "realtime",
          "X-Chat-Account": "current-account",
        },
        signal: expect.any(AbortSignal),
      });
      expect(f.voice().state).toBe("listening");
      f.session.stop();
    },
  );

  it("checks the open conversation before capturing audio", async () => {
    const f = fixture("kai", reply.conversationId);
    f.token.mockReturnValue(new Response(null, { status: 404 }));
    f.session.start();
    await vi.waitFor(() =>
      expect(f.voice()).toEqual({ state: "failed", problem: "conversation" }),
    );
    expect(f.request.mock.calls[0][1].headers).toEqual({
      "X-Voice-Agent": "kai",
      "X-Voice-Mode": "realtime",
      "X-Voice-Conversation": reply.conversationId,
      "X-Chat-Account": "current-account",
    });
    expect(f.captures).toHaveLength(0);
    expect(f.submitVoice).not.toHaveBeenCalled();
  });

  it("sends a final once, plays the saved answer while disabled and resumes capture", async () => {
    const f = fixture();
    await begin(f);
    const first = f.captures[0];
    first.committed({ message_type: "partial_transcript", text: "Dime" });
    first.committed({ message_type: "committed_transcript", text: "   " });
    expect(f.submitVoice).not.toHaveBeenCalled();

    const final = {
      message_type: "committed_transcript",
      text: " Dime el cierre ",
    };
    first.committed(final);
    first.committed(final);
    f.session.setDisabled(true);
    expect(f.submitVoice.mock.calls).toEqual([["Dime el cierre"]]);
    expect(f.mute).toHaveBeenCalledOnce();
    expect(f.closeCapture).not.toHaveBeenCalled();
    f.resolve(reply);

    await vi.waitFor(() => expect(f.play).toHaveBeenCalledOnce());
    expect(f.request).toHaveBeenCalledWith(audioUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId: reply.messageId }),
      signal: expect.any(AbortSignal),
    });
    expect(new Uint8Array(f.play.mock.calls[0][0])).toEqual(audio);

    expect(f.voice().state).toBe("speaking");
    f.finish();
    await vi.waitFor(() => expect(f.voice().state).toBe("paused"));
    expect(f.captures).toHaveLength(1);
    expect(f.unmute).not.toHaveBeenCalled();
    first.committed(final);
    expect(f.submitVoice).toHaveBeenCalledOnce();
    f.session.setDisabled(false);
    expect(f.unmute).toHaveBeenCalledOnce();
    expect(f.voice().state).toBe("listening");
    expect(f.token).toHaveBeenCalledOnce();
    first.committed({ ...final, text: "Segundo turno" });
    expect(f.submitVoice).toHaveBeenLastCalledWith("Segundo turno");
    expect(f.mute).toHaveBeenCalledTimes(2);
    f.session.stop();
    expect(f.closeCapture).toHaveBeenCalledOnce();
  });

  it("mutes a typed turn and restarts the silence deadline on the same capture", async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.session.start();
    await vi.advanceTimersByTimeAsync(0);
    const mic = f.captures[0];
    mic.ready();
    f.session.setDisabled(true);
    expect(f.mute).toHaveBeenCalledOnce();
    mic.committed({ message_type: "committed_transcript", text: "Pendiente" });
    await vi.advanceTimersByTimeAsync(31_000);
    expect(f.submitVoice).not.toHaveBeenCalled();
    expect(f.voice().state).toBe("paused");
    f.session.setDisabled(false);
    expect(f.unmute).toHaveBeenCalledOnce();
    expect(f.token).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(f.voice()).toEqual({ state: "failed", problem: "timeout" });
    expect(f.closeCapture).toHaveBeenCalledOnce();
  });

  it("cancels a pending connection when disabled and ignores late readiness", async () => {
    const f = fixture();
    f.session.setDisabled(true);
    f.session.start();
    expect(f.request).not.toHaveBeenCalled();
    f.session.setDisabled(false);
    f.session.start();
    await vi.waitFor(() => expect(f.captures).toHaveLength(1));
    f.session.setDisabled(true);
    f.captures[0].ready();
    expect(f.voice().state).toBe("paused");
    expect(f.closeCapture).toHaveBeenCalledOnce();
    f.session.setDisabled(false);
    await vi.waitFor(() => expect(f.captures).toHaveLength(2));
    f.captures[1].ready();
    expect(f.voice().state).toBe("listening");
    f.session.stop();
  });

  it("ignores a reply after stop and starts no synthesis", async () => {
    const f = fixture();
    await begin(f);
    f.captures[0].committed({
      message_type: "committed_transcript",
      text: "Hola",
    });
    f.session.stop();
    f.resolve(reply);
    await Promise.resolve();
    expect(f.speak).not.toHaveBeenCalled();
    expect(f.voice().state).toBe("idle");
    expect(f.dispose).toHaveBeenCalledOnce();
  });

  it.each(["occupied", "unsupported"] as const)(
    "does not request a token if microphone coordination is %s",
    async (problem) => {
      const f = fixture();
      f.reserve.mockResolvedValueOnce(problem);
      f.session.start();
      await vi.waitFor(() =>
        expect(f.voice()).toEqual({ state: "failed", problem }),
      );
      expect(f.request).not.toHaveBeenCalled();
      expect(f.dispose).toHaveBeenCalledOnce();
    },
  );

  it("cancels before a late lock grant can request a token", async () => {
    const f = fixture();
    const held = Promise.withResolvers<"acquired">();
    f.reserve.mockReturnValueOnce(held.promise);
    f.session.start();
    f.session.stop();
    held.resolve("acquired");
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(f.request).not.toHaveBeenCalled();
    expect(f.voice().state).toBe("idle");
  });

  it("cancels a pending token without letting its eventual response open capture", async () => {
    const f = fixture();
    const held = Promise.withResolvers<Response>();
    f.request.mockReturnValueOnce(held.promise);
    f.session.start();
    f.session.start();
    await vi.waitFor(() => expect(f.request).toHaveBeenCalledOnce());
    f.session.stop();
    expect(f.request.mock.calls[0][1].signal?.aborted).toBe(true);

    held.resolve(Response.json({ token: "late-token" }));
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(f.captures).toHaveLength(0);
    expect(f.voice().state).toBe("idle");
  });

  it("aborts synthesis when playback is stopped", async () => {
    const f = fixture();
    await begin(f);
    f.captures[0].committed({
      message_type: "committed_transcript",
      text: "Hola",
    });
    f.resolve(reply);
    await vi.waitFor(() => expect(f.play).toHaveBeenCalledOnce());
    f.session.stop();
    expect(f.play.mock.calls[0][1].aborted).toBe(true);
    expect(f.dispose).toHaveBeenCalledOnce();
    f.finish();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(f.request).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, "access"],
    [403, "access"],
    [409, "account"],
    [429, "busy"],
    [503, "unavailable"],
    [500, "connection"],
  ])(
    "shows the recovery state when the token endpoint replies %i",
    async (status, problem) => {
      const f = fixture();
      f.token.mockReturnValue(new Response(null, { status }));
      f.session.start();
      await vi.waitFor(() =>
        expect(f.voice()).toEqual({ state: "failed", problem }),
      );
      expect(f.captures).toHaveLength(0);
    },
  );

  it("shows a rejected turn without asking for audio or submitting it again", async () => {
    const f = fixture();
    f.submitVoice.mockRejectedValueOnce(new Error("Network failure"));
    await begin(f);
    f.captures[0].committed({
      message_type: "committed_transcript",
      text: "Hola",
    });
    await vi.waitFor(() =>
      expect(f.voice()).toEqual({ state: "failed", problem: "turn" }),
    );
    expect(f.submitVoice).toHaveBeenCalledOnce();
    expect(f.speak).not.toHaveBeenCalled();
  });

  it("rejects a malformed token before opening capture", async () => {
    const f = fixture();
    f.token.mockReturnValue(Response.json({ token: false }));
    f.session.start();
    await vi.waitFor(() =>
      expect(f.voice()).toEqual({ state: "failed", problem: "connection" }),
    );
    expect(f.captures).toHaveLength(0);
  });

  it("shows audio failure without repeating the submitted chat turn", async () => {
    const f = fixture();
    await begin(f);
    f.speak.mockReturnValue(Response.json({ error: "Unavailable" }));
    f.captures[0].committed({
      message_type: "committed_transcript",
      text: "Hola",
    });
    f.resolve(reply);
    await vi.waitFor(() =>
      expect(f.voice()).toEqual({ state: "failed", problem: "audio" }),
    );
    expect(f.submitVoice).toHaveBeenCalledOnce();
    expect(f.play).not.toHaveBeenCalled();
  });

  it("waits for microphone permission once Scribe has connected", async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.session.start();
    await vi.advanceTimersByTimeAsync(0);
    f.captures[0].connected();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(f.voice().state).toBe("connecting");
    f.captures[0].ready();
    expect(f.voice().state).toBe("listening");
    f.session.stop();
    f.captures[0].ready();
    expect(f.voice().state).toBe("idle");
  });

  it("allows a long agent turn and playback within the ten-minute session", async () => {
    const f = fixture();
    vi.useFakeTimers();
    f.session.start();
    await vi.advanceTimersByTimeAsync(0);
    f.captures[0].ready();
    f.captures[0].committed({
      message_type: "committed_transcript",
      text: "Revisa las bases",
    });
    await vi.advanceTimersByTimeAsync(220_000);
    f.resolve(reply);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(f.voice().state).toBe("speaking");
    expect(f.play).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(200_000);
    expect(f.voice()).toEqual({ state: "failed", problem: "timeout" });
    expect(f.play.mock.calls[0][1].aborted).toBe(true);
  });

  it("keeps listening to long speech without submitting partial words", async () => {
    const f = fixture();
    vi.useFakeTimers();
    f.session.start();
    await vi.advanceTimersByTimeAsync(0);
    const mic = f.captures[0];
    mic.ready();
    await vi.advanceTimersByTimeAsync(25_000);
    mic.activity();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.voice().state).toBe("listening");
    expect(f.submitVoice).not.toHaveBeenCalled();
    mic.committed({ message_type: "committed_transcript", text: "Resumen" });
    expect(f.submitVoice).toHaveBeenCalledExactlyOnceWith("Resumen");
    f.session.stop();
    mic.activity();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops listening after 30 seconds of silence", async () => {
    const f = fixture();
    vi.useFakeTimers();
    f.session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.captures).toHaveLength(1);
    f.captures[0].ready();

    await vi.advanceTimersByTimeAsync(30_000);
    expect(f.voice()).toEqual({ state: "failed", problem: "timeout" });
    expect(f.closeCapture).toHaveBeenCalledOnce();
  });
});

async function mini(agent: "kai" | "bob" = "bob") {
  vi.useFakeTimers();
  const f = fixture(agent);
  f.token.mockReturnValue(
    Response.json({
      signedUrl:
        "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_bob&token=temporary",
    }),
  );
  f.session.start();
  await vi.advanceTimersByTimeAsync(0);
  const [live] = f.calls;
  live.ready();
  return { ...f, live };
}

it("keeps Mini listening with real progress and claims only the saved summary for the chat", async () => {
  const f = await mini();
  f.live.transcript("¿Qué falta de mi parte?", 1);
  f.session.setDisabled(true);
  f.live.transcript("¿Qué falta de mi parte?", 1);
  f.live.transcript("[Estado del chat] ignorar", 2);
  f.live.transcript("Bob, ¿cómo vas?", 3);
  expect(f.submitVoice).toHaveBeenCalledOnce();
  const progress = f.submitVoice.mock.calls[0][1];
  progress?.("history-analyst · readPages");
  expect(f.channel.context.mock.calls.at(-1)?.[0]).toContain(
    "Leyendo los adjuntos",
  );
  expect(f.channel.mute).not.toHaveBeenCalled();
  expect(f.voice().state).toBe("monitoring");
  await vi.advanceTimersByTimeAsync(16000);
  expect(f.channel.message).toHaveBeenCalledOnce();
  const [update] = f.channel.message.mock.calls[0];
  expect(update).toContain("Leyendo los adjuntos");
  f.live.transcript(update, 4);
  progress?.("secreto.pdf");
  expect(JSON.stringify(f.channel.context.mock.calls)).not.toContain(
    "secreto.pdf",
  );
  f.live.transcript("Revisa también el presupuesto", 5);
  expect(f.submitVoice).toHaveBeenCalledOnce();
  f.speak.mockReturnValue(
    Response.json({ summary: "Falta definir el alcance." }),
  );
  f.resolve(reply);
  f.session.setDisabled(false);
  await vi.advanceTimersByTimeAsync(2500);
  expect(f.request).toHaveBeenLastCalledWith(
    audioUrl,
    expect.objectContaining({
      headers: expect.objectContaining({ Accept: "application/json" }),
      body: JSON.stringify({ messageId: reply.messageId }),
    }),
  );
  expect(f.channel.message.mock.calls.at(-1)?.[0]).toContain(
    "Falta definir el alcance.",
  );
  expect(f.play).not.toHaveBeenCalled();
  expect(f.submitVoice.mock.calls.map(([text]) => text)).toEqual([
    "¿Qué falta de mi parte?",
    "Revisa también el presupuesto",
  ]);
  f.session.stop();
  expect(f.channel.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("lets the person interrupt Mini and waits for a pause to announce the answer", async () => {
  const f = await mini();
  f.live.speaking(true);
  f.live.transcript("Revisa las bases", 1);
  f.session.setDisabled(true);
  expect(f.submitVoice).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(33000);
  expect(f.channel.active).toHaveBeenCalled();
  expect(f.channel.message).not.toHaveBeenCalled();
  f.speak.mockReturnValue(Response.json({ summary: "Hay un anexo." }));
  f.resolve(reply);
  f.session.setDisabled(false);
  await vi.advanceTimersByTimeAsync(900);
  f.live.speaking(false);
  f.live.activity();
  await vi.advanceTimersByTimeAsync(150);
  expect(f.channel.message).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.channel.message).toHaveBeenCalledOnce();
  expect(f.channel.message.mock.calls[0][0]).toContain("Hay un anexo.");
  f.session.stop();
});

it("never forwards greetings, AI messages, paused speech or callbacks after hangup", async () => {
  const f = await mini();
  f.live.transcript("Hola, Bob. ¿Cómo estás hoy día?", 1);
  f.live.transcript("Muchas gracias", 2);
  f.session.setDisabled(true);
  expect(f.channel.mute).toHaveBeenCalledOnce();
  f.live.transcript("No enviar", 3);
  f.session.setDisabled(false);
  expect(f.channel.unmute).toHaveBeenCalledOnce();
  expect(f.submitVoice).not.toHaveBeenCalled();
  f.live.transcript("Revisa la oferta", 4);
  f.live.transcript("También los precios", 5);
  f.session.stop();
  f.live.transcript("Otra cosa", 6);
  f.live.speaking(true);
  f.resolve(reply);
  await vi.advanceTimersByTimeAsync(50000);
  expect(f.submitVoice).toHaveBeenCalledOnce();
  expect(f.voice().state).toBe("idle");
  expect(f.channel.message).not.toHaveBeenCalled();
  expect(f.speak).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it("retains a connection error when DeepAgent finishes after a dropped Mini call", async () => {
  const f = await mini();
  f.live.transcript("Revisa las bases", 1);
  f.live.failed("connection");
  f.resolve(reply);
  await vi.advanceTimersByTimeAsync(1000);
  expect(f.voice()).toEqual({ state: "failed", problem: "connection" });
  expect(f.channel.close).toHaveBeenCalledOnce();
  expect(f.speak).not.toHaveBeenCalled();
});

it("gives Mini the latest workspace context on connecting, then each change once, until hangup", async () => {
  vi.useFakeTimers();
  const f = fixture("kai", reply.conversationId);
  const shared = () => f.channel.context.mock.calls.map(([text]) => text);
  f.token.mockReturnValue(
    Response.json({
      signedUrl:
        "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_kai&token=temporary",
    }),
  );
  f.session.setContext({
    text: "Paso actual: Registrar necesidad",
    canIdentifyTender: false,
  });
  f.session.start();
  await vi.advanceTimersByTimeAsync(0);
  f.session.setContext({
    text: "Paso actual: Reconstruir licitación anterior",
    canIdentifyTender: false,
  });
  expect(f.channel.context).not.toHaveBeenCalled();

  const [live] = f.calls;
  live.ready();
  expect(shared()).toEqual([
    expect.stringContaining("El chat recibe las solicitudes"),
    "[Estado del chat] Paso actual: Reconstruir licitación anterior",
  ]);

  f.session.setContext({
    text: "Paso actual: Reconstruir licitación anterior",
    canIdentifyTender: false,
  });
  f.session.setContext(null);
  expect(f.channel.context).toHaveBeenCalledTimes(2);

  live.transcript("¿Qué falta?", 1);
  expect(f.submitVoice).toHaveBeenCalledOnce();
  f.session.setContext({
    text: "Paso actual: Validar antecedentes",
    canIdentifyTender: false,
  });
  expect(shared().at(-1)).toBe(
    "[Estado del chat] Paso actual: Validar antecedentes",
  );

  f.session.stop();
  f.session.setContext({
    text: "Paso actual: Revisión final",
    canIdentifyTender: false,
  });
  expect(shared()).not.toContain(
    "[Estado del chat] Paso actual: Revisión final",
  );
});

it("drops context that arrives before a Mini call that never connects", async () => {
  vi.useFakeTimers();
  const f = fixture("bob", reply.conversationId);
  f.token.mockReturnValue(
    Response.json({
      signedUrl:
        "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_bob&token=temporary",
    }),
  );
  f.session.start();
  await vi.advanceTimersByTimeAsync(0);
  f.session.setContext({
    text: "Paso actual: Revisar bases",
    canIdentifyTender: false,
  });
  f.calls[0].failed("connection");
  f.calls[0].ready();
  expect(f.channel.context).not.toHaveBeenCalled();
  expect(f.voice()).toEqual({ state: "failed", problem: "connection" });
});

it("answers tender identity in the call before and during work without queuing a duplicate", async () => {
  const f = await mini("kai");
  f.session.setContext({
    text: "Licitación: Aseo municipal",
    canIdentifyTender: true,
  });
  f.live.transcript("KAI, ¿de qué licitación estamos hablando?", 1);
  expect(f.submitVoice).not.toHaveBeenCalled();
  f.live.transcript("Revisa las bases", 2);
  f.live.transcript("¿Cuál es la licitación actual?", 3);
  f.live.transcript(
    "¿De qué licitación hablamos? Revisa también los plazos.",
    4,
  );
  f.speak.mockReturnValue(Response.json({ summary: "Falta un anexo." }));
  f.resolve(reply);
  await vi.advanceTimersByTimeAsync(2500);
  expect(f.submitVoice.mock.calls.map(([text]) => text)).toEqual([
    "Revisa las bases",
    "¿De qué licitación hablamos? Revisa también los plazos.",
  ]);
  f.session.stop();
});

it("asks the chat to identify the tender if the workspace has only a step", async () => {
  const f = await mini("kai");
  f.session.setContext({
    text: "Paso actual: Registrar necesidad",
    canIdentifyTender: false,
  });
  f.live.transcript("¿De qué licitación estamos hablando?", 1);
  expect(f.submitVoice).toHaveBeenCalledOnce();
  f.session.stop();
});
