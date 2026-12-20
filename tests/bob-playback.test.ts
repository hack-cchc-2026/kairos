import type { AudioAlignmentEvent } from "@elevenlabs/react";
import { afterEach, expect, it, vi } from "vitest";
import { createBobPlayback } from "@/hooks/primitives/bob-playback";
import { FakeContext, pcm } from "./fake-audio";

function steady(ms: number, level: number) {
  return Array<number>(ms).fill(level);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function spell(text: string, msPerChar: number): AudioAlignmentEvent {
  const chars = [...text];

  return {
    chars,
    char_start_times_ms: chars.map((_, i) => i * msPerChar),
    char_durations_ms: chars.map(() => msPerChar),
  };
}

function expectFade(levels: number[], full: number) {
  expect(
    levels.every(
      (level, i) =>
        level > 0 && level < full && level <= (levels[i - 1] ?? full),
    ),
  ).toBe(true);
}

function quietAt(turns: [number, boolean][]) {
  const [at, active] = turns[turns.length - 1];
  expect(active).toBe(false);
  return at;
}

function setup() {
  const context = new FakeContext();
  vi.stubGlobal("AudioContext", function () {
    return context;
  });

  const turns: [number, boolean][] = [];
  const playback = createBobPlayback(new AudioContext(), (active) =>
    turns.push([context.ms, active]),
  );

  return { context, playback, turns };
}

it("plays chunks back to back from the moment they arrive and is speaking only while audio plays", () => {
  const { context, playback, turns } = setup();

  playback.enqueue(pcm(100, 0.5));
  const first = context.listen(50);
  playback.enqueue(pcm(100, 0.25));
  const rest = context.listen(250);
  playback.enqueue(pcm(50, 0.5));
  const late = context.listen(100);

  expect([...first, ...rest]).toEqual([
    ...steady(100, 0.5),
    ...steady(100, 0.25),
    ...steady(100, 0),
  ]);
  expect(late).toEqual([...steady(50, 0.5), ...steady(50, 0)]);
  expect(turns).toEqual([
    [0, true],
    [200, false],
    [300, true],
    [350, false],
  ]);
});

it("meters Bob's audio for the waveform", () => {
  const { context, playback } = setup();

  expect(playback.getOutputVolume()).toBe(0);

  playback.enqueue(pcm(100, 0.5));

  expect(playback.getOutputVolume()).toBeCloseTo(0.5, 2);
  expect(playback.getOutputByteFrequencyData().length).toBeGreaterThan(0);
  expect(new Set(playback.getOutputByteFrequencyData())).toEqual(
    new Set([128]),
  );

  context.listen(150);

  expect(playback.getOutputVolume()).toBe(0);
});

it("goes silent and lets go of the audio graph at once on hangup, ready for the next call", () => {
  const { context, playback, turns } = setup();

  playback.enqueue(pcm(100, 0.5));
  playback.enqueue(pcm(100, 0.5));
  context.listen(50);
  playback.stop();
  playback.stop();

  expect(turns).toEqual([
    [0, true],
    [50, false],
  ]);
  expect(context.connections()).toBe(0);
  expect(context.listen(200)).toEqual(steady(200, 0));

  playback.enqueue(pcm(50, 0.25));

  expect(context.listen(100)).toEqual([...steady(50, 0.25), ...steady(50, 0)]);
});

it("drops speech queued behind an interruption and starts the next reply at full volume", () => {
  const { context, playback, turns } = setup();

  playback.enqueue(pcm(500, 0.5), spell("hola mundo", 50));
  playback.enqueue(pcm(500, 0.5), spell("y adios", 50));
  context.listen(100);
  playback.interrupt();
  const tail = context.listen(400);
  playback.enqueue(pcm(100, 0.25));
  const reply = context.listen(200);

  expect(tail.slice(141)).toEqual(steady(259, 0));
  expect(reply).toEqual([...steady(100, 0.25), ...steady(100, 0)]);
  expect(turns.map(([, active]) => active)).toEqual([true, false, true, false]);
});

it("finishes the word Bob is saying when interrupted, then fades out over about 40 ms", () => {
  const { context, playback, turns } = setup();

  playback.enqueue(pcm(1000, 0.5), spell("hola mundo", 100));
  context.listen(250);
  playback.interrupt();
  const tail = context.listen(500);

  expect(tail.slice(0, 150)).toEqual(steady(150, 0.5));
  expectFade(tail.slice(151, 189), 0.5);
  expect(tail.slice(191)).toEqual(steady(309, 0));
  expect(quietAt(turns)).toBeGreaterThanOrEqual(440);
  expect(quietAt(turns)).toBeLessThanOrEqual(441);
});

it("finishes a word that continues into the next chunk", () => {
  const { context, playback } = setup();

  playback.enqueue(pcm(500, 0.5), spell("hola mu", 70));
  playback.enqueue(pcm(500, 0.5), spell("ndo y", 70));
  context.listen(400);
  playback.interrupt();
  const tail = context.listen(400);

  expect(tail.slice(0, 310)).toEqual(steady(310, 0.5));
  expectFade(tail.slice(311, 349), 0.5);
  expect(tail.slice(351)).toEqual(steady(49, 0));
});

it("fades out within about 40 ms when interrupted between words", () => {
  const { context, playback } = setup();

  playback.enqueue(pcm(1000, 0.5), spell("hola mundo", 100));
  context.listen(420);
  playback.interrupt();
  const tail = context.listen(200);

  expectFade(tail.slice(1, 39), 0.5);
  expect(tail.slice(41)).toEqual(steady(159, 0));
});

it.each([
  ["no alignment", undefined],
  ["a word too long to finish", spell(`${"a".repeat(20)} fin`, 80)],
])("fades out gently and stops within 350 ms for %s", (_case, alignment) => {
  const { context, playback, turns } = setup();

  playback.enqueue(pcm(2000, 0.5), alignment);
  context.listen(100);
  playback.interrupt();
  const tail = context.listen(500);

  expectFade(tail.slice(1, 349), 0.5);
  expect(tail.slice(351)).toEqual(steady(149, 0));
  expect(quietAt(turns)).toBeLessThanOrEqual(451);
});

it("starts a reply that arrives during the tail right after it, at full volume", () => {
  const { context, playback, turns } = setup();

  playback.enqueue(pcm(1000, 0.5), spell("hola mundo", 100));
  context.listen(250);
  playback.interrupt();
  context.listen(50);
  playback.enqueue(pcm(100, 0.25));
  const heard = context.listen(300);

  expect(heard.slice(0, 100)).toEqual(steady(100, 0.5));
  expectFade(heard.slice(101, 139), 0.5);
  expect(heard.slice(141, 239)).toEqual(steady(98, 0.25));
  expect(heard.slice(241)).toEqual(steady(59, 0));
  expect(turns.map(([, active]) => active)).toEqual([true, false]);
});

it("never lengthens the tail when interrupted again", () => {
  const { context, playback, turns } = setup();

  playback.interrupt();
  playback.enqueue(pcm(2000, 0.5));
  context.listen(100);
  playback.interrupt();
  context.listen(200);
  playback.interrupt();
  const tail = context.listen(300);

  expect(tail.slice(151)).toEqual(steady(149, 0));
  expect(turns.map(([, active]) => active)).toEqual([true, false]);
});

it("cancels a reply that has not started yet without cutting or overlapping the tail before it", () => {
  const { context, playback } = setup();

  playback.enqueue(pcm(1000, 0.5), spell("hola mundo", 100));
  context.listen(250);
  playback.interrupt();
  context.listen(50);
  playback.enqueue(pcm(100, 0.25));
  context.listen(20);
  playback.interrupt();
  context.listen(10);
  playback.enqueue(pcm(100, 0.25));
  const heard = context.listen(270);

  expect(heard.slice(0, 70)).toEqual(steady(70, 0.5));
  expectFade(heard.slice(71, 109), 0.5);
  expect(heard.slice(111, 209)).toEqual(steady(98, 0.25));
  expect(heard.slice(211)).toEqual(steady(59, 0));
});
