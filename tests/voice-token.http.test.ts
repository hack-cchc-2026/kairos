import { expect, it, vi } from "vitest";
import { chatAccountKey, checkChatAccount } from "../src/server/access";
import { api } from "../src/server/api";
import { Problem } from "../src/server/files";
import { voiceToken } from "../src/server/voice";
import { realtimeGrant } from "../src/shared/voice";

const supplier = { userId: "supplier", agent: "bob" } as const;
const buyer = { userId: "buyer", agent: "kai" } as const;
const secret = (): string | undefined => "sk_secret";
const scribe =
  "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe?max_session_duration_seconds=600";
const signed = "wss://api.elevenlabs.io/v1/convai/conversation?token=t";
const signature =
  "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_bob_mini&conversation_signature=s";
const minis = { bob: "agent_bob_mini", kai: "agent_kai_mini" };
const none = { bob: undefined, kai: undefined };

type Agents = Partial<Record<"bob" | "kai", string>>;

type Sent = { url: string; init: RequestInit };

function elevenLabs(reply: () => Promise<Response>) {
  const sent: Sent[] = [];

  return {
    sent,
    fetch: (url: URL, init: RequestInit) => {
      sent.push({ url: url.toString(), init });
      return reply();
    },
  };
}

function issued(token = "single_use") {
  return elevenLabs(async () => Response.json({ token, expires_in: 900 }));
}

function handler(
  fake: ReturnType<typeof elevenLabs>,
  apiKey = secret,
  agents: Agents = minis,
) {
  return voiceToken({
    apiKey,
    fetch: fake.fetch,
    timeoutMs: 1000,
    realtimeAgents: () => agents,
  });
}

function granted(url = signed) {
  return elevenLabs(async () => Response.json({ signed_url: url }));
}

async function refused(pending: Promise<Response>, status: number) {
  await expect(pending).rejects.toBeInstanceOf(Problem);
  await expect(pending).rejects.toMatchObject({ status });
  await expect(pending).rejects.not.toThrow("sk_secret");
}

it("accepts only the account that opened the chat even when both buyers use KAI", () => {
  const key = chatAccountKey(buyer);
  const other = { ...buyer, userId: "another-buyer" };
  expect(() => checkChatAccount(buyer, key)).not.toThrow();
  expect(() => checkChatAccount(other, key)).toThrow(Problem);
  expect(() => checkChatAccount(buyer, undefined)).toThrow(Problem);
});

it.each([
  ["a Bob supplier", supplier, "bob"],
  ["a KAI buyer", buyer, "kai"],
] as const)(
  "issues %s an uncached single-use Scribe token by default even with private agents configured",
  async (_, viewer, claim) => {
    const fake = issued();
    const response = await handler(fake)(viewer, claim, undefined);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toStrictEqual({ token: "single_use" });
    expect(fake.sent.map((call) => call.url)).toStrictEqual([scribe]);
  },
);

it("asks ElevenLabs for the token with the server-side key and no redirects", async () => {
  const fake = issued();

  await handler(fake)(supplier, "bob", undefined);

  const [{ init }] = fake.sent;
  expect(init.method).toBe("POST");
  expect(new Headers(init.headers).get("xi-api-key")).toBe("sk_secret");
  expect(init.redirect).toBe("error");
  expect(init.body).toBeUndefined();
  expect(init.signal?.aborted).toBe(false);
});

it.each([
  ["a Bob supplier", supplier, "kai"],
  ["a KAI buyer", buyer, "bob"],
] as const)(
  "refuses %s whose page names the other agent",
  async (_, viewer, claim) => {
    const fake = issued();

    await refused(handler(fake)(viewer, claim, undefined), 403);
    expect(fake.sent).toStrictEqual([]);
  },
);

it.each([undefined, "KAI", "Bob", "astra", "", "kai, bob", "agent_kai"])(
  "refuses the agent header %j before contacting ElevenLabs",
  async (claim) => {
    const fake = issued();

    await refused(handler(fake)(supplier, claim, undefined), 403);
    expect(fake.sent).toStrictEqual([]);
  },
);

it.each([
  ["unset", undefined],
  ["empty", ""],
])("fails closed with 503 while the API key is %s", async (_, key) => {
  const fake = issued();

  await refused(handler(fake, () => key)(supplier, "bob", undefined), 503);
  expect(fake.sent).toStrictEqual([]);
});

it.each([
  ["a non-OK status", () => Response.json({ token: "t" }, { status: 401 })],
  ["a missing token", () => Response.json({ signed_url: "wss://x" })],
  ["an empty token", () => Response.json({ token: "" })],
  ["a blank token", () => Response.json({ token: "   " })],
  ["an oversized token", () => Response.json({ token: "a".repeat(4097) })],
  ["a malformed body", () => new Response("{")],
  ["a network failure", () => Promise.reject(new Error("401 for sk_secret"))],
])("hides %s from ElevenLabs behind a 503", async (_, reply) => {
  const fake = elevenLabs(async () => reply());
  await refused(handler(fake)(supplier, "bob", undefined), 503);
});

it("abandons ElevenLabs when it exceeds the time bound", async () => {
  const sent: RequestInit[] = [];
  const pending = voiceToken({
    apiKey: secret,
    timeoutMs: 5,
    realtimeAgents: () => minis,
    fetch: (_, init) => {
      sent.push(init);
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        ),
      );
    },
  })(supplier, "bob", undefined);

  await refused(pending, 503);
  expect(sent[0].signal?.aborted).toBe(true);
});

it("answers 429 to a viewer whose token is in flight and serves others meanwhile", async () => {
  const gate = Promise.withResolvers<void>();
  const fake = elevenLabs(async () => {
    await gate.promise;
    return Response.json({ token: "single_use" });
  });
  const voices = handler(fake);
  const first = voices(supplier, "bob", undefined);

  await refused(voices(supplier, "bob", undefined), 429);

  const other = voices(buyer, "kai", undefined);
  gate.resolve();

  expect((await first).status).toBe(200);
  expect((await other).status).toBe(200);
  expect(fake.sent).toHaveLength(2);
});

it("releases the in-flight guard after an upstream failure", async () => {
  let reply: () => Promise<Response> = () =>
    Promise.reject(new Error("timeout"));
  const fake = elevenLabs(() => reply());
  const voices = handler(fake);

  await refused(voices(supplier, "bob", undefined), 503);
  reply = async () => Response.json({ token: "again" });
  expect(await (await voices(supplier, "bob", undefined)).json()).toStrictEqual(
    {
      token: "again",
    },
  );
});

it.each([
  ["a Bob supplier", supplier, "bob", minis.bob],
  ["a KAI buyer", buyer, "kai", minis.kai],
] as const)(
  "grants %s an uncached signed URL for its own private Realtime Mini",
  async (_, viewer, claim, agentId) => {
    const fake = granted();
    const response = await handler(fake)(viewer, claim, "realtime");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toStrictEqual({ signedUrl: signed });
    expect(fake.sent).toHaveLength(1);

    const [{ url, init }] = fake.sent;
    expect(url).toBe(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${agentId}`,
    );
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("xi-api-key")).toBe("sk_secret");
    expect(init.signal?.aborted).toBe(false);
  },
);

it("passes on a signed URL that carries a conversation signature", async () => {
  const fake = granted(signature);
  const response = await handler(fake)(supplier, "bob", "realtime");

  expect(response.status).toBe(200);
  expect(await response.json()).toStrictEqual({ signedUrl: signature });
});

it("keeps Scribe for the realtime mode while no private agent is configured", async () => {
  const fake = issued();
  const response = await handler(fake, secret, none)(
    supplier,
    "bob",
    "realtime",
  );

  expect(await response.json()).toStrictEqual({ token: "single_use" });
  expect(fake.sent.map((call) => call.url)).toStrictEqual([scribe]);
});

it.each([
  ["only Bob's agent is set", buyer, "kai", { bob: minis.bob }],
  ["only KAI's agent is set", buyer, "kai", { kai: minis.kai }],
  ["only Bob's agent is set, for Bob", supplier, "bob", { bob: minis.bob }],
  ["KAI's agent is blank", buyer, "kai", { bob: minis.bob, kai: "  " }],
  ["both roles share one agent", supplier, "bob", { bob: "same", kai: "same" }],
] as const)(
  "fails closed with 503 and no paid call when %s",
  async (_, viewer, claim, agents) => {
    const fake = granted();

    await refused(
      handler(fake, secret, agents)(viewer, claim, "realtime"),
      503,
    );
    expect(fake.sent).toStrictEqual([]);
  },
);

it.each([
  ["a Bob supplier", supplier, "kai"],
  ["a KAI buyer", buyer, "bob"],
] as const)(
  "refuses a realtime grant to %s whose page names the other agent",
  async (_, viewer, claim) => {
    const fake = granted();

    await refused(handler(fake)(viewer, claim, "realtime"), 403);
    expect(fake.sent).toStrictEqual([]);
  },
);

it.each(["Realtime", "scribe", "", "realtime, scribe"])(
  "refuses the voice mode %j before contacting ElevenLabs",
  async (mode) => {
    const fake = granted();

    await refused(handler(fake)(supplier, "bob", mode), 400);
    expect(fake.sent).toStrictEqual([]);
  },
);

it("fails closed for the realtime mode while the API key is unset", async () => {
  const fake = granted();

  await refused(
    handler(fake, () => undefined)(supplier, "bob", "realtime"),
    503,
  );
  expect(fake.sent).toStrictEqual([]);
});

it.each([
  [
    "a non-OK status",
    () => Response.json({ signed_url: signed }, { status: 401 }),
  ],
  ["a Scribe token", () => Response.json({ token: "t" })],
  [
    "an http URL",
    () =>
      Response.json({
        signed_url: "https://api.elevenlabs.io/v1/convai/conversation?token=t",
      }),
  ],
  [
    "a foreign host",
    () =>
      Response.json({
        signed_url: "wss://evil.test/v1/convai/conversation?token=t",
      }),
  ],
  [
    "another path",
    () =>
      Response.json({
        signed_url: "wss://api.elevenlabs.io/v1/speech?token=t",
      }),
  ],
  [
    "no token",
    () =>
      Response.json({
        signed_url: "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=a",
      }),
  ],
  [
    "a blank token",
    () =>
      Response.json({
        signed_url: "wss://api.elevenlabs.io/v1/convai/conversation?token=",
      }),
  ],
  [
    "a blank conversation signature",
    () =>
      Response.json({
        signed_url:
          "wss://api.elevenlabs.io/v1/convai/conversation?agent_id=a&conversation_signature=%20",
      }),
  ],
  [
    "a signature on a foreign host",
    () =>
      Response.json({
        signed_url:
          "wss://evil.test/v1/convai/conversation?agent_id=a&conversation_signature=s",
      }),
  ],
  ["a malformed body", () => new Response("{")],
  ["a network failure", () => Promise.reject(new Error("401 for sk_secret"))],
])("hides a realtime grant with %s behind a 503", async (_, reply) => {
  const fake = elevenLabs(async () => reply());
  await refused(handler(fake)(supplier, "bob", "realtime"), 503);
});

it("answers 429 to a viewer whose realtime grant is in flight", async () => {
  const gate = Promise.withResolvers<void>();
  const fake = elevenLabs(async () => {
    await gate.promise;
    return Response.json({ signed_url: signed });
  });
  const voices = handler(fake);
  const first = voices(supplier, "bob", "realtime");

  await refused(voices(supplier, "bob", undefined), 429);
  gate.resolve();

  expect((await first).status).toBe(200);
  expect(fake.sent).toHaveLength(1);
});

it.each([
  ["a signed conversation URL", { signedUrl: signed }, true],
  ["a conversation signature URL", { signedUrl: signature }, true],
  ["an extra field", { signedUrl: signed, agentId: "a" }, false],
  [
    "a tokenless URL",
    { signedUrl: "wss://api.elevenlabs.io/v1/convai/conversation" },
    false,
  ],
  ["a Scribe token", { token: "t" }, false],
] as const)("parses %s as a realtime grant", (_, body, valid) => {
  expect(realtimeGrant.safeParse(body).success).toBe(valid);
});

it("wires the route behind the app origin check", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://bob.test");

  try {
    const response = await api.request("/api/voice/token", {
      method: "POST",
      headers: { origin: "https://foreign.test", "x-voice-agent": "bob" },
    });

    expect(response.status).toBe(403);
  } finally {
    vi.unstubAllEnvs();
  }
});
