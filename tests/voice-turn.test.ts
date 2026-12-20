import { afterEach, expect, it, vi } from "vitest";
import { createTurnIndicator } from "@/hooks/primitives/voice-turn";

afterEach(() => {
  vi.useRealTimers();
});

it("keeps Bob's turn through brief gaps and releases it after he stops", () => {
  vi.useFakeTimers();
  let speaking = false;
  const turn = createTurnIndicator((active) => {
    speaking = active;
  });

  turn.onModeChange({ mode: "speaking" });
  expect(speaking).toBe(true);

  for (const gap of [250, 57, 58]) {
    turn.onModeChange({ mode: "listening" });
    vi.advanceTimersByTime(gap);
    expect(speaking).toBe(true);
    turn.onModeChange({ mode: "speaking" });
    vi.advanceTimersByTime(350);
    expect(speaking).toBe(true);
  }

  turn.onModeChange({ mode: "listening" });
  vi.advanceTimersByTime(350);
  expect(speaking).toBe(false);
});

it.each(["onInterruption", "onDisconnect"] as const)(
  "gives up the turn immediately on %s without affecting the next reply",
  (event) => {
    vi.useFakeTimers();
    let speaking = false;
    const turn = createTurnIndicator((active) => {
      speaking = active;
    });

    turn.onModeChange({ mode: "speaking" });
    turn.onModeChange({ mode: "listening" });
    turn[event]();
    expect(speaking).toBe(false);
    turn.onModeChange({ mode: "speaking" });
    vi.advanceTimersByTime(1000);
    expect(speaking).toBe(true);
  },
);
