import type { VoiceContext } from "@/shared/voice";
import { useId, useRef, useState } from "react";
import { XIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  useBobWaveform,
  WAVEFORM_HEIGHT,
  WAVEFORM_WIDTH,
} from "@/hooks/primitives/use-bob-waveform";
import { useVoiceSession } from "@/hooks/primitives/use-voice-session";
import type {
  SubmitVoice,
  Voice,
  VoiceProblem,
} from "@/hooks/primitives/voice-session";
import { sides, type Agent } from "./chat/sides";

const problems: Record<VoiceProblem, (agent: Agent) => string> = {
  access: (agent) =>
    `Inicia sesión con una cuenta de ${sides[agent].role} para hablar con ${agent}.`,
  account: () =>
    "La cuenta cambió. Vuelve a abrir el chat antes de activar el micrófono.",
  conversation: () => "Esta conversación no está disponible para tu cuenta.",
  unavailable: (agent) =>
    `La voz de ${agent} no está disponible por ahora. Intenta más tarde.`,
  busy: (agent) =>
    `La voz de ${agent} está ocupada. Intenta de nuevo en unos minutos.`,
  occupied: () =>
    "El micrófono está en uso en otra pestaña. Termina esa llamada e intenta de nuevo.",
  unsupported: () =>
    "Este navegador no permite coordinar el micrófono entre pestañas. Usa otro navegador o escribe en el chat.",
  microphone: () =>
    "Permite el acceso al micrófono en el navegador e intenta de nuevo.",
  connection: (agent) =>
    `Se perdió la conexión de voz con ${agent}. Revisa tu red e intenta de nuevo.`,
  turn: () =>
    "No se completó el turno de voz. Revisa la conversación antes de volver a enviar el mensaje.",
  audio: () =>
    "No se pudo reproducir el audio. Si hay una respuesta, puedes leerla en el chat.",
  timeout: () =>
    "La sesión de voz terminó por tiempo de espera. Puedes volver a iniciarla.",
};

const startCall = (agent: Agent) => "Hablar con " + agent;
const endCall = () => "Terminar";

const actions = {
  idle: startCall,
  failed: startCall,
  connecting: () => "Cancelar",
  paused: endCall,
  listening: endCall,
  monitoring: endCall,
  processing: endCall,
  speaking: endCall,
};

const statuses = {
  idle: () => "",
  failed: () => "",
  connecting: () => "Conectando…",
  paused: () => "Micrófono en pausa",
  listening: () => "Tu turno",
  monitoring: () => "Sigo trabajando. Te escucho",
  processing: (agent: Agent) => `${agent} está preparando la respuesta`,
  speaking: (agent: Agent) => `${agent} está hablando`,
};

function VoiceNotice({
  agent,
  voice,
  dismissed,
  dismiss,
}: {
  agent: Agent;
  voice: Voice;
  dismissed: boolean;
  dismiss: () => void;
}) {
  if (dismissed || voice.state !== "failed") return null;

  return (
    <div className="absolute top-full right-3 z-10 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-lg shadow-md">
      <Alert variant="destructive">
        <AlertDescription>
          {problems[voice.problem](agent)}
          {voice.problem === "conversation" && (
            <a
              className="inline-flex min-h-11 items-center"
              href="/chat?new=voice"
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir un chat nuevo
            </a>
          )}
        </AlertDescription>
        <AlertAction>
          <Button
            variant="ghost"
            size="icon-sm"
            className="max-sm:size-11"
            aria-label="Cerrar aviso"
            onClick={dismiss}
          >
            <XIcon />
          </Button>
        </AlertAction>
      </Alert>
    </div>
  );
}

function activeCall(state: Voice["state"]) {
  return state !== "idle" && state !== "failed";
}

export function VoiceControl({
  accountKey,
  conversationId,
  context,
  agent,
  disabled,
  submitVoice,
}: {
  agent: Agent;
  disabled: boolean;
  submitVoice: SubmitVoice;
  accountKey: string;
  conversationId: string | null;
  context: VoiceContext | null;
}) {
  const { voice, start, end, listen } = useVoiceSession(
    agent,
    disabled,
    submitVoice,
    accountKey,
    conversationId,
    context,
  );
  const active = activeCall(voice.state);
  const waveform = useBobWaveform(active ? listen : null);
  const [dismissed, setDismissed] = useState(false);
  const call = useRef<HTMLButtonElement>(null);
  const status = useId();
  const label = actions[voice.state](agent);
  const control = active
    ? { onClick: end, title: label, "aria-describedby": status }
    : {
        onClick: begin,
        title: `ElevenLabs transcribe tu voz y recibe datos básicos de la licitación, los avances y un resumen para conversar contigo. Tus solicitudes se guardan en el chat al enviarse. ${agent} puede realizar acciones igual que cuando escribes.`,
      };

  function begin() {
    setDismissed(false);
    start();
  }

  function dismiss() {
    setDismissed(true);
    call.current?.focus();
  }

  return (
    <div className="contents">
      <p
        id={status}
        role="status"
        className="absolute left-[calc(50%+8rem)] text-xs text-quiet max-[1099px]:sr-only"
      >
        {statuses[voice.state](agent)}
      </p>
      <Button
        ref={call}
        data-active={active}
        aria-label={label}
        {...control}
        disabled={disabled && !active}
        className="absolute left-1/2 -translate-x-1/2 h-9 cursor-pointer gap-2 rounded-full px-3 dark:bg-secondary dark:text-secondary-foreground max-[699px]:h-11 max-[699px]:w-24 max-[699px]:flex-col max-[699px]:gap-0 max-[359px]:w-17"
      >
        <canvas
          ref={waveform}
          width={WAVEFORM_WIDTH}
          height={WAVEFORM_HEIGHT}
          aria-hidden="true"
          className="block h-auto w-full min-[700px]:w-24 max-[699px]:group-data-[active=true]/button:max-w-14"
        />
        <span className="text-xs max-[699px]:hidden max-[699px]:group-data-[active=true]/button:inline">
          {label}
        </span>
      </Button>
      <VoiceNotice
        agent={agent}
        voice={voice}
        dismissed={dismissed}
        dismiss={dismiss}
      />
    </div>
  );
}
