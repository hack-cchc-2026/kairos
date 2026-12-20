import type { Camera } from "./graph";
import { clamp } from "./knowledge-paint";

// Camera moves of the knowledge canvas, from the demo: a 420 ms ease-out
// flight to a destination, zoom around a point and the idle drift.

export type View = Pick<Camera, "zoom" | "panX" | "panY" | "yaw" | "pitch">;
export type Flight = { from: View; to: View; at: number };
// Where a move ends: back home, on a node's offset, or around the same point.
export type Aim =
  { to: "home" } | { to: "node"; u: number; v: number } | { to: "here" };

export const home: View = { zoom: 1, panX: 0, panY: 0, yaw: 0, pitch: 0 };
export const zoomRange = { min: 0.72, max: 7 };

export function destination(camera: Camera, zoom: number, aim: Aim): View {
  switch (aim.to) {
    case "home":
      return { ...home, zoom };
    case "node":
      return { ...camera, zoom, panX: -aim.u * zoom, panY: -aim.v * zoom };
    case "here":
      return {
        ...camera,
        zoom,
        panX: (camera.panX * zoom) / camera.zoom,
        panY: (camera.panY * zoom) / camera.zoom,
      };
  }
}

// The view a flight reaches at progress t in [0, 1].
export function glide({ from, to }: Flight, t: number): View {
  const k = 1 - (1 - t) ** 3;
  const mix = (a: number, b: number) => a + (b - a) * k;
  return {
    zoom: mix(from.zoom, to.zoom),
    panX: mix(from.panX, to.panX),
    panY: mix(from.panY, to.panY),
    yaw: mix(from.yaw, to.yaw),
    pitch: mix(from.pitch, to.pitch),
  };
}

// Zoom keeping the point (x, y) of the canvas still. Near zoom 1 the pan
// resets, so the cloud recentres.
export function zoomAround(camera: Camera, zoom: number, x: number, y: number) {
  const next = clamp(zoom, zoomRange.min, zoomRange.max);
  const keep = next > 1.05;
  const shift = (offset: number, pan: number) =>
    keep ? offset - ((offset - pan) * next) / camera.zoom : 0;
  return {
    zoom: next,
    panX: shift(x - camera.width * 0.5, camera.panX),
    panY: shift(y - camera.height * 0.48, camera.panY),
  };
}

// The slow wobble of the idle cloud after `elapsed` ms at `clock`.
export function drift(camera: Camera, clock: number, elapsed: number) {
  return {
    yaw: camera.yaw + Math.cos(clock) * 47e-6 * elapsed,
    pitch: camera.pitch + Math.cos(clock * 0.76) * 23e-6 * elapsed,
  };
}
