"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useReducer, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type Playback = {
  readonly run: number;
  readonly status: "playing" | "paused" | "ended";
};

export type PlaybackEvent = "press" | "finish";

export function advance(playback: Playback, event: PlaybackEvent): Playback {
  const { run, status } = playback;
  if (event === "finish") return { run, status: "ended" };
  if (status === "ended") return { run: run + 1, status: "playing" };
  return { run, status: status === "playing" ? "paused" : "playing" };
}

const controls = {
  playing: { label: "Pausar animación", Icon: Pause },
  paused: { label: "Reanudar animación", Icon: Play },
  ended: { label: "Repetir animación", Icon: RotateCcw },
} satisfies Record<Playback["status"], { label: string; Icon: typeof Pause }>;

export function Player({
  length,
  children,
}: {
  length: number;
  children: ReactNode;
}) {
  const [playback, send] = useReducer(advance, { run: 0, status: "playing" });
  const { label, Icon } = controls[playback.status];

  return (
    <div className="landing-player" data-playback={playback.status}>
      <div key={playback.run} className="landing-reel">
        {children}
        <span
          aria-hidden="true"
          className="landing-clock"
          style={{ animationDuration: `${length}s` }}
          onAnimationEnd={() => send("finish")}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="landing-control"
        aria-label={label}
        title={label}
        onClick={() => send("press")}
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  );
}
