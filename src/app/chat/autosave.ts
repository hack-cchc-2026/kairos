import type { Artifact } from "@/shared/contracts";

type Options = {
  revision: number;
  write: (baseRevision: number) => Promise<Artifact>;
  lock: (value: boolean) => void;
  failed: (message: string) => void;
  saved: (artifact: Artifact) => void;
};

const typingPauseMs = 600;

export function autosave(options: Options) {
  const { write, lock, failed, saved } = options;
  let revision = options.revision;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = false;
  let dirty = false;
  let error = false;
  let disposed = false;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
  }

  function settle() {
    if (!dirty) lock(false);
    else if (!timer) void flush();
  }

  function succeed(artifact: Artifact) {
    revision = artifact.revision;
    saved(artifact);
    settle();
  }

  function fail(message: string) {
    if (disposed) return;
    cancel();
    error = true;
    failed(message);
  }

  async function flush() {
    timer = undefined;
    if (writing) return;
    writing = true;
    dirty = false;
    try {
      const artifact = await write(revision);
      writing = false;
      if (!disposed) succeed(artifact);
    } catch (reason) {
      writing = false;
      fail(
        reason instanceof Error
          ? reason.message
          : "No se pudo guardar el documento.",
      );
    }
  }

  function recover() {
    error = false;
    failed("");
  }

  function edit() {
    if (disposed) return;
    lock(true);
    dirty = true;
    if (error) recover();
    cancel();
    timer = setTimeout(() => void flush(), typingPauseMs);
  }

  function retry() {
    if (disposed || !error) return;
    recover();
    dirty = true;
    void flush();
  }

  function dispose() {
    disposed = true;
    cancel();
  }

  return { edit, retry, dispose };
}
