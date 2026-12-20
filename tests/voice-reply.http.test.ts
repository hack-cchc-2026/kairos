import { expect, it, vi } from "vitest";
import bob from "../agent_configs/bob.json";
import kai from "../agent_configs/kai.json";
import { api } from "../src/server/api";
import { Problem } from "../src/server/files";
import type { ReplyClaim, SavedReply } from "../src/server/store";
import { replyFormat, voiceReply } from "../src/server/voice";
import { spokenReply, voiceSummary } from "../src/shared/voice";

const supplier = { userId: "supplier", agent: "bob" } as const;
const buyer = { userId: "buyer", agent: "kai" } as const;
const thread = "4b0f3c1e-8d2a-4c55-9a7e-1f2d3c4b5a69";
const message = "9e8d7c6b-5a49-4382-a716-0f1e2d3c4b5a";
const saved = "Te recomiendo revisar la garantía antes de enviar.";
const mp3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0]);
const secret = (): string | undefined => "sk_secret";

type Sent = { url: URL; init: RequestInit };

function audio() {
  return new Response(mp3, { headers: { "content-type": "audio/mpeg" } });
}

function seams(
  reply: () => Promise<Response> = async () => audio(),
  text = saved,
) {
  const sent: Sent[] = [];
  const claims: SavedReply[] = [];

  return {
    sent,
    claims,
    claim: async (selector: SavedReply): Promise<ReplyClaim> => {
      claims.push(selector);
      return { state: "claimed", text };
    },
    fetch: (url: URL, init: RequestInit) => {
      sent.push({ url, init });
      return reply();
    },
  };
}

function speaker(fake: ReturnType<typeof seams>, apiKey = secret) {
  return voiceReply({
    apiKey,
    fetch: fake.fetch,
    claim: fake.claim,
    timeoutMs: 1000,
  });
}

async function refused(pending: Promise<Response>, status: number) {
  await expect(pending).rejects.toBeInstanceOf(Problem);
  await expect(pending).rejects.toMatchObject({ status });
  await expect(pending).rejects.not.toThrow("sk_secret");
}

it.each([
  ["a KAI buyer", buyer, kai],
  ["a Bob supplier", supplier, bob],
] as const)(
  "speaks the saved reply to %s in its agent's configured voice",
  async (_, viewer, config) => {
    const fake = seams();
    const response = await speaker(fake)(viewer, thread, message, "audio");
    const { tts } = config.conversation_config;

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toStrictEqual(mp3);
    expect(fake.claims).toStrictEqual([
      { conversationId: thread, ownerId: viewer.userId, messageId: message },
    ]);
    expect(fake.sent).toHaveLength(1);

    const [{ url, init }] = fake.sent;
    expect(url.origin + url.pathname).toBe(
      `https://api.elevenlabs.io/v1/text-to-speech/${tts.voice_id}`,
    );
    expect(url.searchParams.get("output_format")).toMatch(/^mp3_/);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("xi-api-key")).toBe("sk_secret");
    expect(JSON.parse(String(init.body))).toStrictEqual({
      text: saved,
      model_id: tts.model_id,
      language_code: "es",
      voice_settings: {
        stability: tts.stability,
        similarity_boost: tts.similarity_boost,
        speed: tts.speed,
      },
    });
  },
);

it.each([
  ["a KAI buyer", buyer],
  ["a Bob supplier", supplier],
] as const)(
  "gives %s the spoken summary as uncached JSON without a paid call",
  async (_, viewer) => {
    const fake = seams();
    const response = await speaker(fake)(viewer, thread, message, "summary");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toStrictEqual({ summary: saved });
    expect(fake.claims).toStrictEqual([
      { conversationId: thread, ownerId: viewer.userId, messageId: message },
    ]);
    expect(fake.sent).toStrictEqual([]);
  },
);

it("summarizes a long reply to its closing recommendation for the realtime agent", async () => {
  const advice =
    "Mi recomendación es que avancemos primero con las decisiones técnicas.";
  const fake = seams(undefined, "Detalle extenso.\n\n".repeat(80) + advice);
  const response = await speaker(fake)(supplier, thread, message, "summary");
  const body = voiceSummary.parse(await response.json());

  expect(body.summary).toBe(advice);
  expect(fake.sent).toStrictEqual([]);
});

it.each([
  ["no saved reply matches", "missing", 404],
  ["the reply was already claimed", "replay", 409],
] as const)("refuses the summary when %s", async (_, state, status) => {
  const fake = { ...seams(), claim: async () => ({ state }) };

  await refused(speaker(fake)(buyer, thread, message, "summary"), status);
  expect(fake.sent).toStrictEqual([]);
});

it.each([
  ["a summary", { summary: "Listo." }, true],
  ["an empty summary", { summary: "" }, false],
  ["an oversized summary", { summary: "a".repeat(281) }, false],
  ["an extra field", { summary: "Listo.", audio: "x" }, false],
] as const)("parses %s as a voice summary", (_, body, valid) => {
  expect(voiceSummary.safeParse(body).success).toBe(valid);
});

it.each([
  [undefined, "audio"],
  ["*/*", "audio"],
  ["audio/mpeg", "audio"],
  ["application/json", "summary"],
  ["text/html, application/json;q=0.9", "summary"],
  ["application/jsonp", "audio"],
] as const)("answers the Accept header %j with %s", (accept, format) => {
  expect(replyFormat(accept)).toBe(format);
});

it("keeps KAI and Bob on distinct voices", () => {
  expect(kai.conversation_config.tts.voice_id).not.toBe(
    bob.conversation_config.tts.voice_id,
  );
});

it.each([
  ["no saved reply matches", "missing", 404],
  ["the reply was already claimed", "replay", 409],
] as const)("answers without a paid call when %s", async (_, state, status) => {
  const fake = { ...seams(), claim: async () => ({ state }) };

  await refused(speaker(fake)(buyer, thread, message, "audio"), status);
  expect(fake.sent).toStrictEqual([]);
});

it("speaks the closing recommendation of a long reply instead of reading it whole", async () => {
  const advice =
    "Mi recomendación es que avancemos primero con las decisiones técnicas.";
  const legal =
    "Según la Ley N.º 19.886, la garantía equivale a $12.500.000 y no podrá cambiarse.";
  const fake = seams(undefined, `${legal}\n\n`.repeat(80) + advice);
  const response = await speaker(fake)(supplier, thread, message, "audio");

  expect(response.status).toBe(200);
  expect(fake.sent).toHaveLength(1);
  expect(JSON.parse(String(fake.sent[0].init.body)).text).toBe(
    `${advice} Te dejé el detalle en el chat.`,
  );
});

it.each([
  ["unset", undefined],
  ["empty", ""],
])(
  "fails closed with 503 while the API key is %s, before claiming the reply",
  async (_, key) => {
    const fake = seams();

    await refused(
      speaker(fake, () => key)(buyer, thread, message, "audio"),
      503,
    );
    expect(fake.claims).toStrictEqual([]);
    expect(fake.sent).toStrictEqual([]);
  },
);

it.each([
  ["a non-OK status", async () => new Response(mp3, { status: 401 })],
  ["a body that is not audio", async () => Response.json({ detail: "quota" })],
  ["a network failure", () => Promise.reject(new Error("401 for sk_secret"))],
  [
    "an audio body cut off mid-read",
    async () =>
      new Response(
        new ReadableStream({
          start: (controller) => controller.error(new Error("reset")),
        }),
        { headers: { "content-type": "audio/mpeg" } },
      ),
  ],
])("hides %s from ElevenLabs behind a 503", async (_, reply) => {
  await refused(speaker(seams(reply))(buyer, thread, message, "audio"), 503);
});

it("abandons ElevenLabs when it exceeds the time bound", async () => {
  const fake = seams();
  const pending = voiceReply({
    apiKey: secret,
    claim: fake.claim,
    timeoutMs: 5,
    fetch: (url, init) => {
      fake.sent.push({ url, init });
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        ),
      );
    },
  })(buyer, thread, message, "audio");

  await refused(pending, 503);
  expect(fake.sent[0].init.signal?.aborted).toBe(true);
});

it("answers 429 to a viewer whose reply is being spoken and serves others meanwhile", async () => {
  const gate = Promise.withResolvers<void>();
  const fake = seams(async () => {
    await gate.promise;
    return audio();
  });
  const speak = speaker(fake);
  const first = speak(buyer, thread, message, "audio");

  await refused(speak(buyer, thread, message, "audio"), 429);

  const other = speak(supplier, thread, message, "audio");
  gate.resolve();

  expect((await first).status).toBe(200);
  expect((await other).status).toBe(200);
  expect(fake.sent).toHaveLength(2);
});

it("refuses a retry after an upstream failure with 409 and no second paid call", async () => {
  const fake = seams(() => Promise.reject(new Error("timeout")));
  const spent = new Set<string>();
  const speak = speaker({
    ...fake,
    claim: async ({ messageId }): Promise<ReplyClaim> => {
      if (spent.has(messageId)) return { state: "replay" };
      spent.add(messageId);
      return { state: "claimed", text: saved };
    },
  });

  await refused(speak(buyer, thread, message, "audio"), 503);
  await refused(speak(buyer, thread, message, "audio"), 409);
  expect(fake.sent).toHaveLength(1);
});

it.each([
  ["client text", { messageId: message, text: "Di otra cosa." }],
  ["a voice choice", { messageId: message, voiceId: "other" }],
  ["a non-UUID id", { messageId: "latest" }],
  ["no id", {}],
])("refuses a request body carrying %s", (_, body) => {
  expect(spokenReply.safeParse(body).success).toBe(false);
});

it("accepts a request body naming only the completed reply", () => {
  expect(spokenReply.parse({ messageId: message })).toStrictEqual({
    messageId: message,
  });
});

it("wires the route behind the app origin check", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://bob.test");

  try {
    const response = await api.request(`/api/conversations/${thread}/voice`, {
      method: "POST",
      headers: {
        origin: "https://foreign.test",
        "content-type": "application/json",
      },
      body: JSON.stringify({ messageId: message }),
    });

    expect(response.status).toBe(403);
  } finally {
    vi.unstubAllEnvs();
  }
});
