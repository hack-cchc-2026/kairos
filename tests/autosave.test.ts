import { afterEach, beforeEach, expect, it, vi, type Mock } from "vitest";
import { autosave } from "../src/app/chat/autosave";
import type { Artifact } from "../src/shared/contracts";
import { bodyFromText } from "../src/shared/univer";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const artifact = (revision: number): Artifact => ({
  documentId: "doc",
  revision,
  author: "user",
  createdAt: "2026-12-20T00:00:00.000Z",
  title: "Borrador",
  document: bodyFromText("Hola"),
});

type Pending = {
  resolve: (value: Artifact) => void;
  reject: (error: Error) => void;
};

function server() {
  const pending: Pending[] = [];
  const write = vi.fn<(baseRevision: number) => Promise<Artifact>>(
    () =>
      new Promise<Artifact>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
  const answer = async (revision: number) => {
    pending.shift()?.resolve(artifact(revision));
    await vi.advanceTimersByTimeAsync(0);
  };
  const refuse = async (message: string) => {
    pending.shift()?.reject(new Error(message));
    await vi.advanceTimersByTimeAsync(0);
  };
  return { write, answer, refuse };
}

function start(write: (baseRevision: number) => Promise<Artifact>) {
  const screen = {
    lock: vi.fn<(value: boolean) => void>(),
    failed: vi.fn<(message: string) => void>(),
    saved: vi.fn<(artifact: Artifact) => void>(),
  };
  const session = autosave({ revision: 3, write, ...screen });
  return { ...screen, session };
}

const lastLock = (lock: Mock<(value: boolean) => void>) =>
  lock.mock.lastCall?.[0];

it("locks at the first edit and saves once the typing settles", async () => {
  const { write, answer } = server();
  const { session, lock, saved } = start(write);

  session.edit();
  expect(lock).toHaveBeenLastCalledWith(true);
  await vi.advanceTimersByTimeAsync(599);
  expect(write).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(write).toHaveBeenCalledExactlyOnceWith(3);
  expect(lastLock(lock)).toBe(true);

  await answer(4);
  expect(saved).toHaveBeenCalledExactlyOnceWith(artifact(4));
  expect(lastLock(lock)).toBe(false);
});

it("sends a burst of edits as one write", async () => {
  const { write } = server();
  const { session } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(400);
  session.edit();
  await vi.advanceTimersByTimeAsync(400);
  session.edit();
  await vi.advanceTimersByTimeAsync(600);

  expect(write).toHaveBeenCalledExactlyOnceWith(3);
});

it("holds edits made during a write and sends them on the saved revision", async () => {
  const { write, answer } = server();
  const { session, lock, saved } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  session.edit();
  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  expect(write).toHaveBeenCalledTimes(1);

  await answer(4);
  expect(saved).toHaveBeenLastCalledWith(artifact(4));
  expect(write).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenLastCalledWith(4);
  expect(lastLock(lock)).toBe(true);

  await answer(5);
  expect(saved).toHaveBeenLastCalledWith(artifact(5));
  expect(write).toHaveBeenCalledTimes(2);
  expect(lastLock(lock)).toBe(false);
});

it("waits for the debounce when an edit arrives just before a write ends", async () => {
  const { write, answer } = server();
  const { session, lock } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  session.edit();
  await answer(4);
  expect(write).toHaveBeenCalledTimes(1);
  expect(lastLock(lock)).toBe(true);

  await vi.advanceTimersByTimeAsync(600);
  expect(write).toHaveBeenLastCalledWith(4);
});

it("keeps the lock and shows the error without retrying on its own", async () => {
  const { write, refuse } = server();
  const { session, lock, failed } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  session.edit();
  await refuse("El Borrador cambió en otra pestaña.");
  await vi.advanceTimersByTimeAsync(10_000);

  expect(failed).toHaveBeenCalledExactlyOnceWith(
    "El Borrador cambió en otra pestaña.",
  );
  expect(write).toHaveBeenCalledTimes(1);
  expect(lock).not.toHaveBeenCalledWith(false);
});

it("retries on request with the same revision and unlocks when saved", async () => {
  const { write, refuse, answer } = server();
  const { session, lock, failed, saved } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  await refuse("Sin conexión");
  session.retry();

  expect(failed).toHaveBeenLastCalledWith("");
  expect(write).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenLastCalledWith(3);

  await answer(4);
  expect(saved).toHaveBeenCalledExactlyOnceWith(artifact(4));
  expect(lastLock(lock)).toBe(false);
});

it("clears the error at the next edit and saves after the debounce", async () => {
  const { write, refuse } = server();
  const { session, failed } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  await refuse("Sin conexión");
  session.edit();

  expect(failed).toHaveBeenLastCalledWith("");
  expect(write).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(600);
  expect(write).toHaveBeenLastCalledWith(3);
});

it("reports a snapshot the editor cannot read as a failure", async () => {
  const write = vi.fn((): Promise<Artifact> => {
    throw new Error("Quita tablas o imágenes.");
  });
  const { session, failed, lock } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);

  expect(failed).toHaveBeenCalledExactlyOnceWith("Quita tablas o imágenes.");
  expect(lastLock(lock)).toBe(true);
});

it("ignores a retry when nothing failed", async () => {
  const { write } = server();
  const { session, failed } = start(write);

  session.retry();
  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  session.retry();

  expect(write).toHaveBeenCalledTimes(1);
  expect(failed).not.toHaveBeenCalled();
});

it("drops a pending save when disposed", async () => {
  const { write } = server();
  const { session } = start(write);

  session.edit();
  session.dispose();
  await vi.advanceTimersByTimeAsync(600);

  expect(write).not.toHaveBeenCalled();
});

it("stays silent when a save ends after dispose", async () => {
  const { write, answer } = server();
  const { session, lock, saved } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  session.edit();
  session.dispose();
  await answer(4);
  session.edit();
  session.retry();
  await vi.advanceTimersByTimeAsync(600);

  expect(saved).not.toHaveBeenCalled();
  expect(write).toHaveBeenCalledTimes(1);
  expect(lock).toHaveBeenCalledTimes(2);
});

it("stays silent when a failure ends after dispose", async () => {
  const { write, refuse } = server();
  const { session, failed } = start(write);

  session.edit();
  await vi.advanceTimersByTimeAsync(600);
  session.dispose();
  await refuse("tarde");

  expect(failed).not.toHaveBeenCalled();
});
