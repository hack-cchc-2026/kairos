import { event, type Update } from "@/shared/contracts";
import { hc } from "hono/client";
import type { api as router } from "@/server/api";
import type { Original } from "@/workspace/model";

export const api = hc<typeof router>("/").api;

export const originalPath = ({ conversationId, attachmentId }: Original) =>
  "/api/conversations/" + conversationId + "/originals/" + attachmentId;

export async function checked<T extends Response>(request: Promise<T>) {
  const res = await request;
  if (!res.ok) throw new Error((await res.json()).message);
  return res;
}

function reportProgress(event: Update, progress: (label: string) => void) {
  if (event.type === "activity") progress(event.label);
  if (event.type === "delta") progress("writing");
}

export async function send(
  id: string,
  data: FormData,
  update: (event: Update) => void,
  progress?: (label: string) => void,
): Promise<string | null> {
  const response = await checked(
    api.conversations[":id"].turns.$post(
      { param: { id } },
      { init: { body: data } },
    ),
  );
  if (!streams(response)) return null;
  let reply: string | null = null;
  for await (const next of events(response.body)) {
    if (next.type === "completed") reply = next.messageId;
    if (progress) reportProgress(next, progress);
    update(next);
  }
  return reply;
}

const streams = (response: Response) =>
  response.headers.get("content-type")?.startsWith("text/event-stream");

async function* events(body: Response["body"]) {
  if (!body) throw new Error("Respuesta incompleta.");
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    const frames = (buffer + read.value).split("\n\n");
    [buffer] = frames.splice(-1);
    yield* frames.map(parse);
  }
}

const parse = (frame: string) =>
  event.parse(JSON.parse(frame.split("\ndata: ")[1]));
