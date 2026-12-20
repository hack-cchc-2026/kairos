import type { Mode } from "@elevenlabs/react";

const pauseMs = 300;

export function createTurnIndicator(show: (speaking: boolean) => void) {
  let pending: ReturnType<typeof setTimeout> | undefined;

  function release() {
    clearTimeout(pending);
    show(false);
  }

  return {
    onModeChange({ mode }: { mode: Mode }) {
      clearTimeout(pending);

      if (mode === "speaking") {
        show(true);
      } else {
        pending = setTimeout(release, pauseMs);
      }
    },
    onInterruption: release,
    onDisconnect: release,
  };
}
