import { describe, expect, it, vi } from "vitest";
import {
  turnsOf,
  type TurnPorts,
  type PendingTurn,
} from "../src/app/chat/turns";

const message = (text: string) => {
  const data = new FormData();
  data.set("text", text);
  return data;
};

function server(overrides: Partial<TurnPorts> = {}) {
  let conversations = 0;
  const sent: { conversation: string; text: string; requestId: string }[] = [];
  const ports: TurnPorts = {
    create: vi.fn(async () => "conversation-" + ++conversations),
    send: vi.fn(async (conversation: string, data: FormData) => {
      sent.push({
        conversation,
        text: String(data.get("text")),
        requestId: String(data.get("requestId")),
      });
      return "reply-" + sent.length;
    }),
    refresh: vi.fn(async () => {}),
    begin: vi.fn(),
    fail: vi.fn(),
  };
  return { ports: { ...ports, ...overrides }, sent };
}

describe("the turns of a workspace", () => {
  it("opens one conversation for the consecutive turns of a new workspace", async () => {
    const { ports, sent } = server();
    const turns = turnsOf(null, ports);
    await expect(turns.submit(message("Hola"))).resolves.toEqual({
      conversationId: "conversation-1",
      messageId: "reply-1",
    });
    await expect(turns.submit(message("Sigue"))).resolves.toEqual({
      conversationId: "conversation-1",
      messageId: "reply-2",
    });
    expect(ports.create).toHaveBeenCalledOnce();
    expect(sent.map(({ conversation }) => conversation)).toEqual([
      "conversation-1",
      "conversation-1",
    ]);
    expect(turns.state().conversation).toBe("conversation-1");
  });

  it("continues the conversation the workspace opened with", async () => {
    const { ports, sent } = server();
    const turns = turnsOf("existing", ports);
    await expect(turns.submit(message("Hola"))).resolves.toEqual({
      conversationId: "existing",
      messageId: "reply-1",
    });
    expect(ports.create).not.toHaveBeenCalled();
    expect(sent[0].conversation).toBe("existing");
  });

  it("runs one turn at a time, even while a new conversation is being created", async () => {
    const created = Promise.withResolvers<string>();
    const { ports, sent } = server({ create: vi.fn(() => created.promise) });
    const turns = turnsOf(null, ports);
    const first = turns.submit(message("Por voz"));
    await expect(turns.submit(message("Por texto"))).resolves.toBeNull();
    created.resolve("conversation-1");
    await expect(first).resolves.toEqual({
      conversationId: "conversation-1",
      messageId: "reply-1",
    });
    expect(ports.create).toHaveBeenCalledOnce();
    expect(ports.begin).toHaveBeenCalledOnce();
    expect(sent.map(({ text }) => text)).toEqual(["Por voz"]);
    await expect(turns.submit(message("Ahora sí"))).resolves.toEqual({
      conversationId: "conversation-1",
      messageId: "reply-2",
    });
  });

  it("holds every turn while an editor has unsaved text", async () => {
    const { ports, sent } = server();
    const turns = turnsOf("existing", ports);
    const changed = vi.fn();
    turns.subscribe(changed);
    turns.setUnsaved(true);
    expect(changed).toHaveBeenCalledOnce();
    await expect(turns.submit(message("Hola"))).resolves.toBeNull();
    expect(sent).toEqual([]);
    expect(ports.begin).not.toHaveBeenCalled();
    expect(turns.state().unsaved).toBe(true);
    turns.setUnsaved(false);
    await expect(turns.submit(message("Hola"))).resolves.toEqual({
      conversationId: "existing",
      messageId: "reply-1",
    });
  });

  it("delivers nothing for a failed turn, shows the thread and keeps the conversation", async () => {
    const { ports } = server({ send: vi.fn(async () => null) });
    const turns = turnsOf(null, ports);
    await expect(turns.submit(message("Hola"))).resolves.toBeNull();
    expect(ports.refresh).toHaveBeenCalledWith("conversation-1");
    await turns.submit(message("Otra vez"));
    expect(ports.create).toHaveBeenCalledOnce();
    expect(turns.state()).toEqual({
      conversation: "conversation-1",
      pending: null,
      unsaved: false,
    });
  });

  it("reports an error, delivers nothing and lets the next turn try again", async () => {
    const { ports, sent } = server({
      create: vi
        .fn()
        .mockRejectedValueOnce(new Error("Sin conexión."))
        .mockResolvedValueOnce("conversation-1"),
    });
    const turns = turnsOf(null, ports);
    await expect(turns.submit(message("Hola"))).resolves.toBeNull();
    expect(ports.fail).toHaveBeenCalledWith("Error: Sin conexión.");
    expect(turns.state()).toEqual({
      conversation: null,
      pending: null,
      unsaved: false,
    });
    await expect(turns.submit(message("Hola"))).resolves.toEqual({
      conversationId: "conversation-1",
      messageId: "reply-1",
    });
    expect(sent).toHaveLength(1);
  });

  it("delivers nothing when the reply cannot be shown", async () => {
    const { ports } = server({
      refresh: vi.fn(async () => {
        throw new Error("No se pudo leer la conversación.");
      }),
    });
    const turns = turnsOf("existing", ports);
    await expect(turns.submit(message("Hola"))).resolves.toBeNull();
    expect(ports.fail).toHaveBeenCalledWith(
      "Error: No se pudo leer la conversación.",
    );
    expect(turns.state().pending).toBeNull();
  });

  it("shows the text of the turn while it runs and tells subscribers", async () => {
    const reply = Promise.withResolvers<string | null>();
    const { ports } = server({ send: vi.fn(() => reply.promise) });
    const turns = turnsOf("existing", ports);
    const seen: PendingTurn[] = [];
    const stop = turns.subscribe(() => seen.push(turns.state().pending));
    const turn = turns.submit(message("Hola"));
    expect(turns.state().pending).toEqual({ kind: "sending", text: "Hola" });
    reply.resolve("reply-1");
    await turn;
    expect(turns.state().pending).toBeNull();
    expect(seen.at(0)).toEqual({ kind: "sending", text: "Hola" });
    expect(seen.at(-1)).toBeNull();
    stop();
    await turns.submit(message("Otra"));
    expect(seen.at(-1)).toBeNull();
    expect(seen).not.toContainEqual({ kind: "sending", text: "Otra" });
  });

  it("gives each turn its own request id", async () => {
    const { ports, sent } = server();
    const turns = turnsOf("existing", ports);
    await turns.submit(message("Uno"));
    await turns.submit(message("Dos"));
    const [first, second] = sent.map(({ requestId }) => requestId);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toMatch(/^[0-9a-f-]{36}$/);
    expect(first).not.toBe(second);
  });
});

it("blocks text and voice submissions while recovering an admitted turn", async () => {
  const { ports, sent } = server();
  const turns = turnsOf("existing", ports, "running");
  expect(turns.state().pending).toEqual({ kind: "recovering" });
  await expect(turns.submit(message("Hola"))).resolves.toBeNull();
  expect(sent).toHaveLength(0);
});
