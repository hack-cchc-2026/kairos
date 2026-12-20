import { vi } from "vitest";

type Message = {
  role: string;
  content: string | null;
  tool_calls?: { function: { name: string } }[];
};
export type ModelRequest = {
  system: string;
  tools: string[];
  messages: Message[];
};
type Call = { call: string; args: unknown };
// One tool call, several in one reply (run in parallel), or a final text.
export type Reply = Call | { calls: Call[] } | { text: string };

function chunk(id: number, choices: unknown[], extra = {}) {
  const item = {
    id: "chatcmpl-" + id,
    object: "chat.completion.chunk",
    model: "gpt-test",
    created: 1,
    choices,
    ...extra,
  };
  return "data: " + JSON.stringify(item) + "\n\n";
}
function callsOf(reply: Reply) {
  if ("calls" in reply) return reply.calls;
  return "call" in reply ? [reply] : [];
}
function respond(id: number, reply: Reply, stream: boolean) {
  const calls = callsOf(reply);
  const message =
    "text" in reply
      ? { role: "assistant", content: reply.text }
      : {
          role: "assistant",
          content: null,
          tool_calls: calls.map((call, index) => ({
            index,
            id: "call_" + id + "_" + index,
            type: "function",
            function: {
              name: call.call,
              arguments: JSON.stringify(call.args),
            },
          })),
        };
  const finish = "text" in reply ? "stop" : "tool_calls";
  const usage = { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 };
  if (!stream)
    return Response.json({
      id: "chatcmpl-" + id,
      object: "chat.completion",
      model: "gpt-test",
      created: 1,
      choices: [{ index: 0, message, finish_reason: finish }],
      usage,
    });
  const body =
    chunk(id, [{ index: 0, delta: message, finish_reason: null }]) +
    chunk(id, [{ index: 0, delta: {}, finish_reason: finish }]) +
    chunk(id, [], { usage }) +
    "data: [DONE]\n\n";
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream" },
  });
}

// A web search answer: a price with the page it cites, or nothing found.
export type Found = { amount: number; url: string } | null;

// One web search call that reports 100 input and 5 output tokens.
function searched(found: Found) {
  return Response.json({
    output: [
      { type: "web_search_call", id: "ws_1", status: "completed" },
      {
        type: "message",
        role: "assistant",
        content: [
          {
            type: "output_text",
            text: found ? "PRECIO=" + found.amount : "PRECIO=NO",
            annotations: found
              ? [{ type: "url_citation", url: found.url, title: "Precio" }]
              : [],
          },
        ],
      },
    ],
    usage: { input_tokens: 100, output_tokens: 5 },
  });
}

// Stubs the OpenAI endpoint. Each request reports usage of 10 input and 2
// output tokens. A Responses request is a web price search for `search`.
export function fakeModel(
  script: (request: ModelRequest) => Reply,
  search: (query: string) => Found = () => null,
) {
  const requests: ModelRequest[] = [];
  vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:1/v1");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_MODEL", "gpt-test");
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const sent = new Request(input, init);
      const body = await sent.json();
      if (sent.url.endsWith("/responses")) return searched(search(body.input));
      const messages: Message[] = body.messages;
      const request = {
        system: JSON.stringify(
          messages.find((m) => m.role === "system")?.content ?? "",
        ),
        tools: (body.tools ?? [])
          .map((t: { function: { name: string } }) => t.function.name)
          .sort(),
        messages,
      };
      requests.push(request);
      return respond(requests.length, script(request), body.stream === true);
    },
  );
  return requests;
}
export function answered(request: ModelRequest) {
  return request.messages.at(-1)?.role === "tool";
}
