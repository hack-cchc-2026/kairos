import { afterEach, expect, it, vi } from "vitest";
import { recover } from "../src/app/chat/recovery";
import { turnsOf } from "../src/app/chat/turns";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const statuses = (...states: string[]) => {
  const fetch = vi.fn();
  for (const status of states)
    fetch.mockResolvedValueOnce(Response.json({ status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

const screen = () => ({
  refresh: vi.fn<(id: string) => Promise<void>>(async () => {}),
  fail: vi.fn<(message: string) => void>(),
  done: vi.fn<() => void>(),
});

it("waits while the turn runs, then shows the conversation as it ended", async () => {
  vi.useFakeTimers();
  const fetch = statuses("running", "running", "completed");
  const shown = screen();
  const recovery = recover("thread", new AbortController().signal, shown);

  await vi.advanceTimersByTimeAsync(2000);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(shown.refresh).not.toHaveBeenCalled();
  expect(shown.done).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(2000);
  await recovery;
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch).toHaveBeenCalledWith(
    "/api/conversations/thread",
    expect.objectContaining({ method: "GET" }),
  );
  expect(shown.refresh).toHaveBeenCalledExactlyOnceWith("thread");
  expect(shown.fail).not.toHaveBeenCalled();
  expect(shown.done).toHaveBeenCalledOnce();
});

it("shows a turn that failed and unlocks", async () => {
  statuses("failed");
  const shown = screen();

  await recover("thread", new AbortController().signal, shown);

  expect(shown.refresh).toHaveBeenCalledExactlyOnceWith("thread");
  expect(shown.fail).toHaveBeenCalledExactlyOnceWith(
    "No se pudo completar el turno. Vuelve a intentarlo.",
  );
  expect(shown.done).toHaveBeenCalledOnce();
});

it("shows a read that fails and unlocks", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { message: "Conversación inexistente." },
          { status: 404 },
        ),
      ),
  );
  const shown = screen();

  await recover("thread", new AbortController().signal, shown);

  expect(shown.refresh).not.toHaveBeenCalled();
  expect(shown.fail).toHaveBeenCalledExactlyOnceWith(
    "Error: Conversación inexistente.",
  );
  expect(shown.done).toHaveBeenCalledOnce();
});

it("stops reading when the page leaves, and shows nothing", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(async () => Response.json({ status: "running" }));
  vi.stubGlobal("fetch", fetch);
  const leave = new AbortController();
  const shown = screen();
  const recovery = recover("thread", leave.signal, shown);

  await vi.advanceTimersByTimeAsync(500);
  leave.abort();
  await recovery;
  await vi.advanceTimersByTimeAsync(10_000);

  expect(fetch).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  expect(shown.refresh).not.toHaveBeenCalled();
  expect(shown.fail).not.toHaveBeenCalled();
  expect(shown.done).not.toHaveBeenCalled();
});

it("allows the next submission only after the saved answer loads", async () => {
  statuses("completed");
  const loaded = Promise.withResolvers<void>();
  const send = vi.fn(async () => "answer");
  const turns = turnsOf(
    "thread",
    {
      create: vi.fn(),
      send,
      refresh: () => loaded.promise,
      begin: vi.fn(),
      fail: vi.fn(),
    },
    "running",
  );
  const ready = Promise.withResolvers<void>();
  const unsubscribe = turns.subscribe(() => ready.resolve());
  const stop = turns.resume();
  await expect(turns.submit(new FormData())).resolves.toBeNull();
  expect(send).not.toHaveBeenCalled();
  loaded.resolve();
  await ready.promise;
  unsubscribe();
  stop?.();
  expect(turns.state().pending).toBeNull();
  await turns.submit(new FormData());
  expect(send).toHaveBeenCalledOnce();
});
