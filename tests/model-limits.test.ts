import { afterEach, expect, it, vi } from "vitest";
import { profiles } from "../src/profile";
import { defineLimits } from "../src/profile/limits";
import { runTurn } from "../src/server/agent";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function completion(index: number, read: boolean) {
  const delta = read
    ? {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: "call_" + index,
            type: "function",
            function: {
              name: "readPages",
              arguments: JSON.stringify({ id: "doc", page: 1, offset: 1 }),
            },
          },
        ],
      }
    : { role: "assistant", content: "done" };
  const chunks = [
    { index: 0, delta, finish_reason: null },
    { index: 0, delta: {}, finish_reason: read ? "tool_calls" : "stop" },
  ];
  const data = chunks
    .map(
      (choice) =>
        "data: " +
        JSON.stringify({
          id: "chatcmpl-" + index,
          object: "chat.completion.chunk",
          model: "gpt-4o-mini",
          created: 1,
          choices: [choice],
        }) +
        "\n\n",
    )
    .join("");
  return new Response(data + "data: [DONE]\n\n", {
    headers: { "Content-Type": "text/event-stream" },
  });
}
function provider(reads: number) {
  const requests: {
    max_tokens?: number;
    max_completion_tokens?: number;
    reasoning_effort?: string;
    tools?: unknown[];
    messages: { content: string }[];
  }[] = [];
  vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:1/v1");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_MODEL", "gpt-4o-mini");
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(await request.json());
      return completion(requests.length, requests.length <= reads);
    },
  );
  return requests;
}
function invoke(limits: ReturnType<typeof defineLimits>) {
  return runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "Read",
      files: [{ id: "doc", name: "doc.txt", pages: ["abcdef"] }],
      history: [],
      artifact: null,
    },
    { ...profiles.kai, limits },
    AbortSignal.timeout(10000),
    () => {},
    "live",
  );
}
it("applies per-call token and page slice limits and accepts the exact call budget", async () => {
  const requests = provider(1);
  await invoke(
    defineLimits({
      maxReadChars: 3,
      maxOutputTokens: 123,
      maxModelCalls: 2,
      maxToolCalls: 1,
    }),
  );
  expect(requests).toHaveLength(2);
  for (const req of requests)
    expect(req.max_tokens ?? req.max_completion_tokens).toBe(123);
  expect(JSON.parse(requests[1].messages.at(-1)!.content)).toEqual({
    text: "bcd",
    length: 6,
  });
});
it("stops before an extra provider call", async () => {
  const requests = provider(1);
  await expect(invoke(defineLimits({ maxModelCalls: 1 }))).rejects.toThrow(
    "Model limit",
  );
  expect(requests).toHaveLength(1);
});
it("stops before an extra tool call", async () => {
  const requests = provider(2);
  await expect(invoke(defineLimits({ maxToolCalls: 1 }))).rejects.toThrow(
    "Tool denied",
  );
  expect(requests).toHaveLength(2);
});
it("allows profiles to exceed both default call budgets", async () => {
  const requests = provider(11);
  await expect(
    invoke(defineLimits({ maxModelCalls: 12, maxToolCalls: 11 })),
  ).resolves.toMatchObject({ text: "done" });
  expect(requests).toHaveLength(12);
});
it("turns reasoning off, since gpt-6-luna refuses function tools with it on chat completions", async () => {
  const requests = provider(1);
  vi.stubEnv("OPENAI_MODEL", "gpt-6-luna");
  await invoke(defineLimits({ maxModelCalls: 2, maxToolCalls: 1 }));
  expect(requests[0].tools?.length).toBeGreaterThan(0);
  for (const req of requests) expect(req.reasoning_effort).toBe("none");
});

it("offers Luna document tools without unsupported Unicode property escapes", async () => {
  const requests = provider(0);
  vi.stubEnv("OPENAI_MODEL", "gpt-6-luna");
  await invoke(defineLimits({ maxModelCalls: 1 }));
  const tools = JSON.stringify(requests[0].tools);
  expect(tools).toContain('"createDocument"');
  expect(tools).not.toContain("\\p{");
});

it("streams Astra through Responses with tools, medium reasoning and storage off", async () => {
  vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:1/v1");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_MODEL", "gpt-6.3-astra");
  const requests: Request[] = [];
  const events = [
    {
      type: "response.output_text.delta",
      item_id: "msg_1",
      output_index: 0,
      content_index: 0,
      delta: "done",
    },
    {
      type: "response.completed",
      response: {
        id: "resp_1",
        model: "gpt-6.3-astra",
        status: "completed",
        output: [],
        usage: { input_tokens: 7, output_tokens: 3, total_tokens: 10 },
      },
    },
  ];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      return new Response(
        events
          .map((event) => "data: " + JSON.stringify(event) + "\n\n")
          .join(""),
        {
          headers: { "Content-Type": "text/event-stream" },
        },
      );
    },
  );
  const result = await invoke(defineLimits({ maxOutputTokens: 480 }));
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toBe("http://127.0.0.1:1/v1/responses");
  expect(await requests[0].json()).toMatchObject({
    model: "gpt-6.3-astra",
    stream: true,
    store: false,
    max_output_tokens: 480,
    reasoning: { effort: "medium" },
    tools: expect.arrayContaining([
      expect.objectContaining({ name: "readPages" }),
    ]),
  });
  expect(result.text).toBe("done");
});

it("refuses a live turn without an explicit model", async () => {
  vi.stubEnv("OPENAI_MODEL", undefined);
  await expect(invoke(defineLimits({}))).rejects.toThrow(
    "Missing OPENAI_MODEL",
  );
});
