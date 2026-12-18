import { afterEach, expect, it, vi } from "vitest";
import { profile } from "../src/profile";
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
      text: "Read",
      files: [{ id: "doc", name: "doc.txt", pages: ["abcdef"] }],
      history: [],
      artifact: null,
    },
    { ...profile, limits },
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
