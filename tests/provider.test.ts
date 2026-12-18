import { it, expect, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { runTurn } from "../src/server/agent";
import { profile, defineTool } from "../src/profile";
import { RunTrace } from "../src/server/trace";
import { z } from "zod";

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
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push(body.messages.at(-1).content);
    offered.push(
      body.tools.map((t: { function: { name: string } }) => t.function.name),
    );
    const first = offered.length === 1;
    const delta = first
      ? {
          role: "assistant",
          tool_calls: [
            {
              index: 0,
              id: "call_1",
              type: "function",
              function: { name: "convertLength", arguments: '{"meters":2}' },
            },
          ],
        }
      : { role: "assistant", content: "200 cm" };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const item = {
      id: "chatcmpl-" + offered.length,
      object: "chat.completion.chunk",
      model: "gpt-4o-mini",
      created: 1,
    };
    for (const choice of [
      { index: 0, delta, finish_reason: null },
      { index: 0, delta: {}, finish_reason: first ? "tool_calls" : "stop" },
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
  try {
    const trace = new RunTrace("run", "gpt-4o-mini");
    const result = await runTurn(
      {
        text: "Convert 2 meters",
        summary: "Old decision",
        accountNotes: "Use metric",
        files: [],
        history: [],
        artifact: null,
      },
      { ...profile, tools: [conversion] },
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
    ).toEqual(["model", "convertLength", "model"]);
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
      "createDraft",
      "readPages",
    ]);
  } finally {
    vi.unstubAllEnvs();
    server.close();
  }
}, 15000);
