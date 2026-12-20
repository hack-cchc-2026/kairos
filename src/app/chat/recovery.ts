import { api, checked } from "./network";

const failed = "No se pudo completar el turno. Vuelve a intentarlo.";

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

async function pollUntilTurnEnds(id: string, signal: AbortSignal) {
  const param = { param: { id } };
  while (true) {
    const response = await checked(
      api.conversations[":id"].$get(param, { init: { signal } }),
    );
    const { status } = await response.json();
    if (status !== "running") return status;
    await pause(2000, signal);
  }
}

type Screen = {
  refresh: (id: string) => Promise<void>;
  fail: (message: string) => void;
  done: () => void;
};

export async function recover(id: string, signal: AbortSignal, show: Screen) {
  try {
    const status = await pollUntilTurnEnds(id, signal);
    await show.refresh(id);
    if (status === "failed") show.fail(failed);
  } catch (error) {
    if (!signal.aborted) show.fail(String(error));
  }
  if (!signal.aborted) show.done();
}
