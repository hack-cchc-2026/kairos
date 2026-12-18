import { event, type Update } from "@/shared/contracts";
export async function request(path: string, body?: FormData | string) {
  const res = await fetch("/api/conversations" + path, {
    method: body ? "POST" : "GET",
    body,
  });
  if (!res.ok) throw new Error((await res.json()).message);
  return res;
}
export async function send(
  id: string,
  data: FormData,
  update: (event: Update) => void,
) {
  const response = await request("/" + id + "/turns", data);
  if (!response.headers.get("content-type")?.startsWith("text/event-stream"))
    return;
  if (!response.body) throw new Error("Respuesta incompleta.");
  let buffer = "";
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const frames = (buffer + value).split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames)
      update(event.parse(JSON.parse(frame.split("\ndata: ")[1])));
  }
}
