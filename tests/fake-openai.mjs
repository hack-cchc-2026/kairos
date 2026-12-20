// A scripted OpenAI-compatible endpoint for `npm run live` without a paid key.
// It searches the attachment, cites the best page and answers.
import { createServer } from "node:http";

const port = Number(process.env.FAKE_OPENAI_PORT ?? 55473);
function next(messages) {
  const last = messages.at(-1);
  if (last.role !== "tool") {
    const { request } = JSON.parse(last.content);
    const query = request.match(/«(.+)»/)?.[1] ?? request;
    return { call: "searchPages", args: { query } };
  }
  const previous = messages.at(-2).tool_calls[0].function.name;
  if (previous === "searchPages") {
    const [match] = JSON.parse(last.content);
    if (!match) return { text: "No encontré la cláusula." };
    return {
      call: "cite",
      args: {
        attachmentId: match.attachmentId,
        page: match.page,
        quote: match.excerpt,
      },
    };
  }
  const cite = JSON.parse(messages.at(-2).tool_calls[0].function.arguments);
  return { text: "La cláusula está en la página " + cite.page + "." };
}
function sse(reply, id) {
  const delta =
    "call" in reply
      ? {
          role: "assistant",
          tool_calls: [
            {
              index: 0,
              id: "call_" + id,
              type: "function",
              function: {
                name: reply.call,
                arguments: JSON.stringify(reply.args),
              },
            },
          ],
        }
      : { role: "assistant", content: reply.text };
  const base = { id: "chatcmpl-" + id, object: "chat.completion.chunk" };
  const usage = {
    prompt_tokens: 100,
    completion_tokens: 20,
    total_tokens: 120,
  };
  return [
    { ...base, choices: [{ index: 0, delta, finish_reason: null }] },
    {
      ...base,
      choices: [
        {
          index: 0,
          delta: {},
          finish_reason: "call" in reply ? "tool_calls" : "stop",
        },
      ],
    },
    { ...base, choices: [], usage },
  ]
    .map((item) => "data: " + JSON.stringify(item) + "\n\n")
    .join("");
}
let count = 0;
createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.end(sse(next(body.messages), ++count) + "data: [DONE]\n\n");
}).listen(port, "127.0.0.1", () =>
  console.log("Fake OpenAI on http://127.0.0.1:" + port + "/v1"),
);
