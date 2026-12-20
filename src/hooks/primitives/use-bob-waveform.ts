"use client";

import { useCallback } from "react";

type Voice = "bob" | "you";

type Sound = { voice: Voice; volume: number; frequency: Uint8Array };

type Meter = {
  getInputVolume: () => number;
  getInputByteFrequencyData: () => Uint8Array;
  getOutputVolume: () => number;
  getOutputByteFrequencyData: () => Uint8Array;
};

const columns = 44;
const rows = 9;
const spacing = 10;
const tau = 2 * Math.PI;
const bands = [
  { end: 0.1, cycles: 1.4, rate: 0.8, weight: 0.55 },
  { end: 0.25, cycles: 2.4, rate: 1.25, weight: 0.42 },
  { end: 0.5, cycles: 3.8, rate: 1.85, weight: 0.3 },
  { end: 1, cycles: 5.6, rate: 2.6, weight: 0.2 },
];

const voices: Record<Voice, { rest: number; gain: number }> = {
  bob: { rest: 0.4, gain: 1 },
  you: { rest: 0, gain: 0.5 },
};

export const WAVEFORM_WIDTH = 448;
export const WAVEFORM_HEIGHT = 104;

export function hear(meter: Meter, speaking: boolean): Sound {
  return speaking
    ? {
        voice: "bob",
        volume: meter.getOutputVolume(),
        frequency: meter.getOutputByteFrequencyData(),
      }
    : {
        voice: "you",
        volume: meter.getInputVolume(),
        frequency: meter.getInputByteFrequencyData(),
      };
}

function spectrum(frequency: Uint8Array) {
  let from = 0;

  return bands.map(({ end }) => {
    const to = Math.floor(frequency.length * end);
    let sum = 0;

    for (let i = from; i < to; i++) sum += frequency[i];

    const average = sum / (255 * Math.max(1, to - from));
    from = to;
    return average;
  });
}

function draw(
  context: CanvasRenderingContext2D,
  phase: number,
  level: number,
  energy: number[],
  rest = voices.bob.rest,
) {
  context.clearRect(0, 0, WAVEFORM_WIDTH, WAVEFORM_HEIGHT);

  for (let column = 0; column < columns; column++) {
    const x = column / (columns - 1);
    const taper = Math.min(1, 6 * x, 6 * (1 - x));
    const helix = Math.sin(tau * 1.6 * x - phase);
    const ripple = bands.reduce(
      (sum, band, index) =>
        sum +
        band.weight *
          energy[index] *
          Math.sin(tau * band.cycles * x - phase * band.rate),
      0,
    );
    const height =
      taper * (helix * (rest + level * 1.8) + ripple * level * 1.6);

    for (let row = 0; row < rows; row++) {
      const y = row - (rows - 1) / 2;
      const distance = Math.abs(Math.abs(y) - Math.abs(height));
      const light = Math.exp(-3 * distance * distance);
      const base = row === 4 ? 0.26 : 0;
      context.globalAlpha = taper * (base + (0.96 - base) * light);
      context.beginPath();
      context.arc(
        WAVEFORM_WIDTH / 2 + (column - (columns - 1) / 2) * spacing,
        WAVEFORM_HEIGHT / 2 + y * spacing,
        2.5 + 1.7 * light,
        0,
        tau,
      );
      context.fill();
    }
  }
}

export function useBobWaveform(listen: (() => Sound) | null) {
  return useCallback(
    (canvas: HTMLCanvasElement | null) => {
      const context = canvas?.getContext("2d");

      if (!canvas || !context) return;

      context.fillStyle =
        getComputedStyle(canvas).getPropertyValue("--bob-wave");
      const motion = matchMedia("(prefers-reduced-motion: reduce)");
      let frame = 0;
      let level = 0;

      function render(time: number) {
        if (!context) return;

        if (!listen || motion.matches) {
          draw(context, 0.3, 0.62, [0.32, 0.22, 0.05, 0]);
          return;
        }

        const { voice, volume, frequency } = listen();
        const { rest, gain } = voices[voice];
        const target = Math.min(1, Math.sqrt(volume * 3));
        level += (target - level) * (target > level ? 0.5 : 0.12);
        draw(context, time / 500, level * gain, spectrum(frequency), rest);
        frame = requestAnimationFrame(render);
      }

      function restart() {
        cancelAnimationFrame(frame);
        render(performance.now());
      }

      motion.addEventListener("change", restart);
      restart();

      return () => {
        cancelAnimationFrame(frame);
        motion.removeEventListener("change", restart);
      };
    },
    [listen],
  );
}
