import { it, expect, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { runTurn } from "../src/server/agent";
import { profiles, defineTool } from "../src/profile";
import { RunTrace } from "../src/server/trace";
import { z } from "zod";

type Body = {
  messages: { content: string }[];
  tools: { function: { name: string } }[];
};
type Delta = { role: "assistant"; content?: string; tool_calls?: unknown[] };
const call = (name: string, args: object): Delta => ({
  role: "assistant",
  tool_calls: [
    {
      index: 0,
      id: "call_" + name,
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
// Streams one scripted OpenAI chat completion per request.
async function fakeModel(reply: (body: Body) => Delta) {
  let count = 0;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const delta = reply(JSON.parse(raw));
    const item = {
      id: "chatcmpl-" + ++count,
      object: "chat.completion.chunk",
      model: "gpt-4o-mini",
      created: 1,
    };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const choice of [
      { index: 0, delta, finish_reason: null },
      {
        index: 0,
        delta: {},
        finish_reason: delta.tool_calls ? "tool_calls" : "stop",
      },
    ])
      res.write(
        "data: " + JSON.stringify({ ...item, choices: [choice] }) + "\n\n",
      );
    res.write(
      "data: " +
        JSON.stringify({
          ...item,
          choices: [],
          usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
        }) +
        "\n\n",
    );
    res.end("data: [DONE]\n\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing port");
  vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:" + address.port + "/v1");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_MODEL", "gpt-4o-mini");
  return server;
}

it("limits the tools offered by Deep Agents and actually executes a profile tool", async () => {
  const requests: string[] = [];
  const offered: string[][] = [];
  const convert = vi.fn(async ({ meters }: { meters: number }) => meters * 100);
  const conversion = defineTool({
    name: "convertLength",
    description: "Meters to centimeters",
    input: z.object({ meters: z.number() }),
    output: z.number(),
    execute: convert,
  });
  const server = await fakeModel((body) => {
    requests.push(body.messages.at(-1)?.content ?? "");
    offered.push(body.tools.map((t) => t.function.name));
    return offered.length === 1
      ? call("convertLength", { meters: 2 })
      : { role: "assistant", content: "200 cm" };
  });
  try {
    const trace = new RunTrace("run", "kai", "gpt-4o-mini");
    const result = await runTurn(
      {
        conversationId: "c",
        ownerId: "u",
        text: "Convert 2 meters",
        summary: "Old decision",
        accountNotes: "Use metric",
        files: [],
        history: [],
        artifact: null,
      },
      { ...profiles.kai, tools: [conversion], subagents: [] },
      AbortSignal.timeout(12000),
      () => {},
      "live",
      trace,
    );
    expect(JSON.parse(requests[0])).toMatchObject({
      request: "Convert 2 meters",
      summary: "Old decision",
      accountNotes: "Use metric",
    });
    expect(
      trace
        .events(true)
        .slice(1)
        .map((e) => e.properties.$ai_span_name),
    ).toEqual(["kai", "convertLength", "kai"]);
    expect(trace.events(true)[1].properties).toMatchObject({
      $ai_input_tokens: 10,
      $ai_output_tokens: 2,
    });
    expect(JSON.stringify(trace.events(true))).not.toMatch(
      /Old decision|Use metric|meters|200 cm/,
    );
    expect(result.text).toBe("200 cm");
    expect(convert).toHaveBeenCalledOnce();
    expect(offered[0].sort()).toEqual([
      "cite",
      "convertLength",
      "createDocument",
      "readPages",
      "searchPages",
    ]);
  } finally {
    vi.unstubAllEnvs();
    server.close();
  }
}, 15000);

it("tells the model whether a cited quote is on its page and still records every citation", async () => {
  const quote = "Cantidad de la Partida p2: 12.826,8 m².";
  const answers: string[] = [];
  const server = await fakeModel((body) => {
    const last = body.messages.at(-1)?.content ?? "";
    if (body.messages.length > 2) answers.push(last);
    if (answers.length === 0)
      return call("cite", {
        attachmentId: "scan",
        page: 1,
        quote: "12.826,8 m<sup>2</sup>",
      });
    if (answers.length === 1)
      return call("cite", { attachmentId: "scan", page: 1, quote });
    return { role: "assistant", content: "12.826,8 m², página 1" };
  });
  try {
    const result = await runTurn(
      {
        conversationId: "c",
        ownerId: "u",
        text: "¿Cantidad de la Partida p2?",
        summary: "",
        accountNotes: "",
        files: [
          {
            id: "scan",
            name: "scan.pdf",
            pages: ['[["p2","12.826,8","m<sup>2</sup>"]].\n' + quote],
          },
        ],
        history: [],
        artifact: null,
      },
      { ...profiles.kai, tools: [], subagents: [] },
      AbortSignal.timeout(12000),
      () => {},
      "live",
      new RunTrace("run", "kai", "gpt-4o-mini"),
    );
    expect(answers[0]).toMatch(/not found/i);
    expect(answers[1]).toMatch(/found on page 1/i);
    // Final verification in the turn still sees the failed attempt.
    expect(result.refs.map((r) => r.quote)).toEqual([
      "12.826,8 m<sup>2</sup>",
      quote,
    ]);
  } finally {
    vi.unstubAllEnvs();
    server.close();
  }
}, 15000);
