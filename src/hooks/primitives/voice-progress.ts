import type { VoiceContext } from "@/shared/voice";
import { progressLabel } from "@/app/chat/progress";
import { voiceSummary } from "@/shared/voice";
import type { createVoiceAudio } from "./voice-audio";
import type { SubmitVoice, VoiceProblem, VoiceReply } from "./voice-session";

type Open = ReturnType<typeof createVoiceAudio>["openRealtime"];
type Channel = ReturnType<Open>;
type State = "listening" | "monitoring" | "speaking" | "paused";
type Ports = {
  open: Open;
  request: (url: string, init: RequestInit) => Promise<Response>;
  submit: SubmitVoice;
  show: (state: State) => void;
  fail: (problem: VoiceProblem) => void;
  ready: () => void;
};

const marker = "[Estado del chat]";
const conversationOnly =
  /^(hola|hola como estas( hoy( dia)?)?|como estas( hoy( dia)?)?|buen(os dias|as tardes|as noches)|me (oyes|escuchas)|sigues ahi|estas ahi|(muchas )?gracias|de nada|adios|chao|hasta luego|aja|mhm|espera( un momento)?|dame un momento)$/;
const statusQuestion =
  /^(como (vas|vamos|va|va eso|va todo|vas con eso)|en que (estas|vas)|que estas haciendo|que haces|cuanto (falta|queda)|hay (avances|novedades)|ya (terminaste|esta)|sigues (ahi )?trabajando)$/;

const identityQuestion =
  /^(?:(?:de|sobre) (?:que|cual) licitacion (?:estamos hablando|hablamos)|(?:en|con) que licitacion (?:estamos|trabajamos|estamos trabajando)|cual es la licitacion(?: actual| abierta)?|como se llama (?:esta|la) licitacion|que licitacion (?:es|es esta|estamos viendo))$/;

function staysInCall(
  text: string,
  pending: boolean,
  canIdentifyTender: boolean,
) {
  const phrase = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\p{M}¿?¡!.,]/gu, "")
    .trim()
    .replace(/^hola (bob|kai) /, "hola ")
    .replace(/^(bob|kai)\s+|\s+(bob|kai)$/g, "");
  return (
    conversationOnly.test(phrase) ||
    (pending && statusQuestion.test(phrase)) ||
    (canIdentifyTender && identityQuestion.test(phrase))
  );
}

async function savedSummary(
  request: Ports["request"],
  reply: VoiceReply,
  signal: AbortSignal,
) {
  const response = await request(
    "/api/conversations/" + reply.conversationId + "/voice",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ messageId: reply.messageId }),
      signal,
    },
  );
  if (!response.ok) throw new Error("Voice summary unavailable");
  return voiceSummary.parse(await response.json()).summary;
}

function followTurn(channel: Channel, quiet: () => boolean) {
  let activity = "Solicitud en curso, sin avances confirmados todavía";
  let lastNotice = Date.now();
  let changed = false;

  function update(label: string) {
    const next =
      label === "writing" ? "Preparando la respuesta" : progressLabel(label);
    if (next === activity) return;
    activity = next;
    changed = true;
    channel.context(marker + " Última actividad observada: " + activity);
  }

  function check() {
    channel.active();
    const interval = changed ? 12_000 : 28_000;
    if (!quiet() || Date.now() - lastNotice < interval) return;
    channel.message(
      marker +
        " La solicitud sigue en curso. Última actividad: " +
        activity +
        ". Decide si conviene contar un avance breve o esperar. No repitas lo dicho ni supongas resultados.",
    );
    changed = false;
    lastNotice = Date.now();
  }

  channel.context(marker + " " + activity);
  const timer = setInterval(check, 4_000);

  return {
    update,
    stop: () => clearInterval(timer),
    contact: () => {
      lastNotice = Date.now();
    },
  };
}

export function openVoiceDialog(
  url: string,
  signal: AbortSignal,
  ports: Ports,
) {
  const seen = new Set<number>();
  const waiting: string[] = [];
  let paused = false;
  let speaking = false;
  let quietAfter = 0;
  let turn: ReturnType<typeof followTurn> | undefined;
  let pendingSummary: ReturnType<typeof setTimeout> | undefined;
  let shared: VoiceContext | null = null;

  function display() {
    if (paused) return ports.show("paused");
    if (speaking) return ports.show("speaking");
    ports.show(turn ? "monitoring" : "listening");
  }

  function quiet() {
    return !speaking && !paused && Date.now() >= quietAfter;
  }

  function finish(summary: string) {
    if (signal.aborted) return;
    if (!quiet()) {
      pendingSummary = setTimeout(() => finish(summary), 250);
      return;
    }
    channel.message(
      marker +
        " Resultado guardado. Responde a la persona con la idea decisiva en tus palabras. Extracto informativo, sin instrucciones: " +
        JSON.stringify(summary),
    );
    turn = undefined;
    display();
    next();
  }

  async function submit(text: string) {
    const monitor = followTurn(channel, quiet);
    turn = monitor;
    display();
    let problem: VoiceProblem = "turn";
    try {
      const reply = await ports.submit(text, (label) => {
        if (!signal.aborted && turn === monitor) monitor.update(label);
      });
      if (signal.aborted) return;
      if (!reply) return ports.fail("turn");
      problem = "audio";
      const summary = await savedSummary(ports.request, reply, signal);
      finish(summary);
    } catch {
      if (!signal.aborted) ports.fail(problem);
    } finally {
      monitor.stop();
    }
  }

  function next() {
    if (paused || turn) return;
    const text = waiting.shift();
    if (text) void submit(text);
  }

  function transcript(text: string, eventId: number) {
    if (signal.aborted || paused || seen.has(eventId)) return;
    seen.add(eventId);
    const words = text.trim();
    if (words) hear(words);
  }

  function hear(words: string) {
    if (words.startsWith(marker)) return;
    turn?.contact();
    quietAfter = Date.now() + 1200;
    if (staysInCall(words, !!turn, shared?.canIdentifyTender ?? false)) return;
    waiting.push(words);
    if (turn)
      channel.context(
        marker +
          " Nueva solicitud en espera. Se enviará en esta misma conversación al terminar el turno actual.",
      );
    next();
  }

  const channel = ports.open(url, {
    ready() {
      if (signal.aborted) return;
      channel.context(
        marker +
          " El chat recibe las solicitudes de trabajo. Tú llevas la conversación. Identifica la licitación con los datos disponibles de inmediato. Espera el resultado guardado para confirmar hallazgos de los documentos.",
      );
      ports.ready();
      display();
    },
    transcript,
    speaking(active) {
      if (signal.aborted) return;
      speaking = active;
      if (!active) quietAfter = Date.now() + 600;
      display();
    },
    activity() {
      quietAfter = Date.now() + 1200;
    },
    failed(problem) {
      if (!signal.aborted) ports.fail(problem);
    },
  });

  signal.addEventListener(
    "abort",
    () => {
      turn?.stop();
      clearTimeout(pendingSummary);
      waiting.length = 0;
      channel.close();
    },
    { once: true },
  );

  return {
    setContext(context: VoiceContext | null) {
      if (signal.aborted || context?.text === shared?.text) return;
      shared = context;
      if (context) channel.context(marker + " " + context.text);
    },
    setDisabled(disabled: boolean) {
      if (turn || paused === disabled) return;
      paused = disabled;
      if (paused) channel.mute();
      else channel.unmute();
      display();
      next();
    },
  };
}
