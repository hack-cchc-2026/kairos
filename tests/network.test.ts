import { afterEach, expect, it, vi } from "vitest";
import { api, checked, send } from "../src/app/chat/network";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("sends typed memory JSON to the existing same-origin endpoint", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ message: "Revisá los datos." }, { status: 400 }),
    );
  vi.stubGlobal("fetch", fetch);
  const json = { enabled: true, notes: "test" };
  await expect(checked(api.memory.$post({ json }))).rejects.toThrow(
    "Revisá los datos.",
  );
  expect(fetch).toHaveBeenCalledWith(
    "/api/memory",
    expect.objectContaining({ method: "POST", body: JSON.stringify(json) }),
  );
});
it("preserves multipart uploads and consumes SSE or duplicate acknowledgements", async () => {
  const event = { type: "delta", text: "reply" };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response("event: delta\ndata: " + JSON.stringify(event) + "\n\n", {
        headers: { "Content-Type": "text/event-stream" },
      }),
    )
    .mockResolvedValueOnce(Response.json({ status: "completed" }));
  vi.stubGlobal("fetch", fetch);
  const data = new FormData();
  data.append("files", new File(["hello"], "doc.txt"));
  const update = vi.fn();
  await send("thread", data, update);
  await send("thread", data, update);
  expect(fetch).toHaveBeenCalledWith(
    "/api/conversations/thread/turns",
    expect.objectContaining({ method: "POST", body: data }),
  );
  expect(update).toHaveBeenCalledExactlyOnceWith(event);
});
const stream = (...events: object[]) =>
  new Response(
    events
      .map((event) => "event: x\ndata: " + JSON.stringify(event) + "\n\n")
      .join(""),
    { headers: { "Content-Type": "text/event-stream" } },
  );
it("gives the stored reply of a completed turn and none for a failed one or an acknowledgement", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        stream(
          { type: "started", messageId: "question" },
          { type: "delta", text: "Hola" },
          { type: "completed", messageId: "reply" },
        ),
      )
      .mockResolvedValueOnce(
        stream(
          { type: "started", messageId: "question" },
          { type: "failed", message: "Se agotó el tiempo del turno." },
        ),
      )
      .mockResolvedValueOnce(Response.json({ status: "completed" })),
  );
  const update = vi.fn();
  await expect(send("thread", new FormData(), update)).resolves.toBe("reply");
  await expect(send("thread", new FormData(), update)).resolves.toBeNull();
  await expect(send("thread", new FormData(), update)).resolves.toBeNull();
  expect(update).toHaveBeenCalledWith({
    type: "failed",
    message: "Se agotó el tiempo del turno.",
  });
});
it("surfaces a stream with no body as an incomplete reply", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(null, {
        headers: { "Content-Type": "text/event-stream" },
      }),
    ),
  );
  await expect(send("thread", new FormData(), vi.fn())).rejects.toThrow(
    "Respuesta incompleta.",
  );
});
it("reads an event that arrives split across reads of the stream", async () => {
  const frame =
    "event: x\ndata: " +
    JSON.stringify({ type: "completed", messageId: "reply" }) +
    "\n\n";
  const bytes = new TextEncoder().encode(frame);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, 20));
      controller.enqueue(bytes.slice(20));
      controller.close();
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(body, {
        headers: { "Content-Type": "text/event-stream" },
      }),
    ),
  );
  const update = vi.fn();
  await expect(send("thread", new FormData(), update)).resolves.toBe("reply");
  expect(update).toHaveBeenCalledExactlyOnceWith({
    type: "completed",
    messageId: "reply",
  });
});

it("reports real activity and the start of writing without exposing streamed text", async () => {
  const progress = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        stream(
          { type: "started", messageId: "question" },
          { type: "activity", label: "history-analyst · readPages" },
          { type: "delta", text: "Private information" },
          { type: "completed", messageId: "reply" },
        ),
      ),
  );
  await send("thread", new FormData(), vi.fn(), progress);
  expect(progress.mock.calls).toEqual([
    ["history-analyst · readPages"],
    ["writing"],
  ]);
});
