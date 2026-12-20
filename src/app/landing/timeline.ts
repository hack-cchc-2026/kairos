import type { CSSProperties } from "react";

const build = 4.8;
const floor = 1.2;
const floors = 5;
const built = build + floor * floors;

export const beats = {
  meet: 2,
  shaken: 3.6,
  helmeted: 4.4,
  build,
  floor,
  floors,
  promise: 6.2,
  built,
  cleared: built + 1,
  ribbon: built + 1.2,
  snip: built + 1.6,
  cut: built + 2.4,
  end: built + 4.8,
};

export const floorAt = (index: number) => build + floor * (index + 0.5);

type Fill = "none" | "forwards" | "backwards" | "both";

export type Cue = {
  readonly name: string;
  readonly at: number;
  readonly length: number;
  readonly timing?: string;
  readonly count?: number;
  readonly fill?: Fill;
  readonly reveals?: boolean;
};

export const show = (at: number, until: number): Cue => ({
  name: "landing-shown",
  at,
  length: until - at,
  timing: "step-end",
  reveals: true,
});

export const hideUntil = (at: number): Cue => ({
  name: "landing-hidden",
  at: 0,
  length: at,
  timing: "step-end",
});

export function play(...cues: Cue[]): CSSProperties {
  const animation = cues
    .map(
      ({ name, at, length, timing = "linear", count = 1, fill = "none" }) =>
        `${name} ${length}s ${timing} ${at}s ${count} ${fill}`,
    )
    .join(", ");

  return cues.some((cue) => cue.reveals)
    ? { opacity: 0, animation }
    : { animation };
}
