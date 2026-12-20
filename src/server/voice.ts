import { z } from "zod";
import bob from "../../agent_configs/bob.json";
import kai from "../../agent_configs/kai.json";
import { agentByRole, type AgentId } from "../shared/agents";
import { realtimeGrant, scribeToken, voiceSummary } from "../shared/voice";
import type { Viewer } from "./access";
import { Problem } from "./files";
import { spokenSummary } from "./spoken-summary";
import type { ReplyClaim, SavedReply } from "./store";

type Fetch = (url: URL, init: RequestInit) => Promise<Response>;

export type Provider = {
  apiKey: () => string | undefined;
  fetch: Fetch;
  timeoutMs: number;
};

const elevenLabs = "https://api.elevenlabs.io/v1/";

const claims = z.enum(agentByRole);

const modes = z.literal("realtime").optional();

const signedUrl = z.object({ signed_url: realtimeGrant.shape.signedUrl });

type Method = "GET" | "POST";

type Grant = { token: string } | z.infer<typeof realtimeGrant>;

type RealtimeAgents = () => Partial<Record<AgentId, string | undefined>>;

export type ReplyFormat = "audio" | "summary";

const uncached = { "Cache-Control": "no-store" };

const configs: Record<AgentId, typeof kai> = { kai, bob };

export function unavailable() {
  return new Problem(503, "La voz no está disponible.");
}

export function apiKey(provider: Provider) {
  const key = provider.apiKey();

  if (!key) throw unavailable();

  return key;
}

function oneAtATime() {
  const busy = new Set<string>();

  return async <T>(viewer: Viewer, work: () => Promise<T>) => {
    if (busy.has(viewer.userId))
      throw new Problem(429, "Ya hay una solicitud de voz en curso.");

    busy.add(viewer.userId);

    try {
      return await work();
    } finally {
      busy.delete(viewer.userId);
    }
  };
}

async function call(
  { fetch, timeoutMs }: Provider,
  key: string,
  path: string,
  method: Method,
  body?: string,
) {
  const response = await fetch(new URL(path, elevenLabs), {
    method,
    headers: { "content-type": "application/json", "xi-api-key": key },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => {
    throw unavailable();
  });

  if (!response.ok) throw unavailable();

  return response;
}

async function issue(provider: Provider, key: string): Promise<Grant> {
  const response = await call(
    provider,
    key,
    "single-use-token/realtime_scribe?max_session_duration_seconds=600",
    "POST",
  );
  const body = scribeToken.safeParse(await response.json().catch(() => null));

  if (!body.success) throw unavailable();

  return { token: body.data.token };
}

async function sign(
  provider: Provider,
  key: string,
  agentId: string,
): Promise<Grant> {
  const response = await call(
    provider,
    key,
    `convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`,
    "GET",
  );
  const body = signedUrl.safeParse(await response.json().catch(() => null));

  if (!body.success) throw unavailable();

  return { signedUrl: body.data.signed_url };
}

// Each role talks to its own private Mini. Either both are set and distinct,
// or neither is and the realtime mode keeps Scribe.
function privateAgent(agents: RealtimeAgents, agent: AgentId) {
  const { kai = "", bob = "" } = agents();
  const ids: Record<AgentId, string> = { kai: kai.trim(), bob: bob.trim() };

  const configured = new Set(Object.values(ids).filter(Boolean));
  if (configured.size === 0) return undefined;
  if (configured.size !== 2) throw unavailable();

  return ids[agent];
}

export function voiceToken(
  provider: Provider & { realtimeAgents: RealtimeAgents },
) {
  const once = oneAtATime();

  return async (
    viewer: Viewer,
    claim: string | undefined,
    mode: string | undefined,
  ) => {
    if (claims.safeParse(claim).data !== viewer.agent)
      throw new Problem(403, "La voz no corresponde a esta cuenta.");

    const requested = modes.safeParse(mode);

    if (!requested.success)
      throw new Problem(400, "Modo de voz no reconocido.");

    const key = apiKey(provider);
    const agentId =
      requested.data === "realtime"
        ? privateAgent(provider.realtimeAgents, viewer.agent)
        : undefined;
    const grant = await once(viewer, () =>
      agentId === undefined
        ? issue(provider, key)
        : sign(provider, key, agentId),
    );

    return Response.json(grant, { headers: uncached });
  };
}

function speech(agent: AgentId, text: string) {
  const { tts } = configs[agent].conversation_config;

  return {
    path: `text-to-speech/${encodeURIComponent(tts.voice_id)}?output_format=mp3_44100_64`,
    body: JSON.stringify({
      text,
      model_id: tts.model_id,
      language_code: "es",
      voice_settings: {
        stability: tts.stability,
        similarity_boost: tts.similarity_boost,
        speed: tts.speed,
      },
    }),
  };
}

export async function speak(
  provider: Provider,
  key: string,
  agent: AgentId,
  text: string,
) {
  const { path, body } = speech(agent, text);
  const response = await call(provider, key, path, "POST", body);

  if (!response.headers.get("content-type")?.startsWith("audio/mpeg"))
    throw unavailable();

  return response.arrayBuffer().catch(() => {
    throw unavailable();
  });
}

export function voiceReply(
  provider: Provider & {
    claim: (reply: SavedReply) => Promise<ReplyClaim>;
  },
) {
  const once = oneAtATime();

  return async (
    viewer: Viewer,
    conversationId: string,
    messageId: string,
    format: ReplyFormat,
  ) => {
    const key = format === "audio" ? apiKey(provider) : undefined;

    return once(viewer, async () => {
      const claim = await provider.claim({
        conversationId,
        ownerId: viewer.userId,
        messageId,
      });

      if (claim.state === "missing")
        throw new Problem(404, "Respuesta no disponible.");

      if (claim.state === "replay")
        throw new Problem(409, "Esta respuesta ya se pidió en voz alta.");

      const summary = spokenSummary(claim.text, format);

      if (key === undefined)
        return Response.json(voiceSummary.parse({ summary }), {
          headers: uncached,
        });

      return new Response(await speak(provider, key, viewer.agent, summary), {
        headers: { "Content-Type": "audio/mpeg", ...uncached },
      });
    });
  };
}

export function replyFormat(accept: string | undefined): ReplyFormat {
  const types = (accept ?? "").split(",").map((type) => type.split(";")[0]);

  return types.some((type) => type.trim() === "application/json")
    ? "summary"
    : "audio";
}
