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
it("surfaces a stream with no body as an incomplete reply", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(null, {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
  );
  await expect(send("thread", new FormData(), vi.fn())).rejects.toThrow(
    "Respuesta incompleta.",
  );
});
