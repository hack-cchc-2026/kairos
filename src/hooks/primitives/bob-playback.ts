import type { AudioAlignmentEvent } from "@elevenlabs/react";

const pcmRate = 24000;
const fade = 0.04;
const cap = 0.35;
const separator = /[\s\p{P}]/u;
const voiceHz = { low: 100, high: 8000 };

type Mark = { at: number; kind: "letter" | "gap" | "unknown" };

type Speech = {
  gain: GainNode;
  start: number;
  clips: Map<AudioBufferSourceNode, number>;
  marks: Mark[];
};

function decode(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.length >> 1);

  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }

  return samples;
}

function marksOf(start: number, alignment?: AudioAlignmentEvent): Mark[] {
  if (!alignment?.chars.length) return [{ at: start, kind: "unknown" }];

  return alignment.chars.map((char, i) => ({
    at: start + alignment.char_start_times_ms[i] / 1000,
    kind: separator.test(char) ? "gap" : "letter",
  }));
}

function wordEnd(marks: Mark[], now: number) {
  const here = marks.findLastIndex((mark) => mark.at <= now);

  if (here < 0 || marks[here].kind === "gap") return now;

  const next = marks.slice(here).find((mark) => mark.kind !== "letter");
  return next?.kind === "gap" ? next.at : undefined;
}

function fadeWindow(speech: Speech, now: number, cursor: number) {
  if (speech.start > now) return { from: now, to: now };

  const limit = Math.max(now, Math.min(now + cap, cursor));
  const end = wordEnd(speech.marks, now);

  if (end === undefined || end >= limit) return { from: now, to: limit };

  const to = Math.min(end + fade, limit);
  return { from: Math.max(now, to - fade), to };
}

export function createBobPlayback(
  context: AudioContext,
  speaking: (active: boolean) => void,
  output: AudioNode = context.destination,
) {
  const analyser = context.createAnalyser();
  const spectrum = new Uint8Array(analyser.frequencyBinCount);
  const hzPerBin = context.sampleRate / analyser.fftSize;
  const band = [
    Math.floor(voiceHz.low / hzPerBin),
    Math.ceil(voiceHz.high / hzPerBin),
  ];
  const speeches = new Set<Speech>();
  let current: Speech | undefined;
  let cursor = 0;

  function release(speech: Speech, source: AudioBufferSourceNode) {
    source.onended = null;
    source.disconnect();
    speech.clips.delete(source);

    if (speech.clips.size > 0) return;

    speech.gain.disconnect();
    speeches.delete(speech);

    if (speech === current) current = undefined;

    if (speeches.size === 0) speaking(false);
  }

  function voice() {
    analyser.getByteFrequencyData(spectrum);
    return spectrum.subarray(band[0], band[1]);
  }

  return {
    enqueue(base64: string, alignment?: AudioAlignmentEvent) {
      const samples = decode(base64);

      if (samples.length === 0) return;

      const buffer = context.createBuffer(1, samples.length, pcmRate);
      buffer.copyToChannel(samples, 0);
      const start = Math.max(context.currentTime, cursor);

      if (!current) {
        const gain = context.createGain();
        gain.connect(analyser).connect(output);
        current = { gain, start, clips: new Map(), marks: [] };

        if (speeches.size === 0) speaking(true);

        speeches.add(current);
      }

      const speech = current;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(speech.gain);
      source.onended = () => release(speech, source);
      source.start(start);
      speech.clips.set(source, start);
      speech.marks.push(...marksOf(start, alignment));
      cursor = start + buffer.duration;
    },

    interrupt() {
      const speech = current;

      if (!speech) return;

      current = undefined;
      const now = context.currentTime;
      const { from, to } = fadeWindow(speech, now, cursor);
      speech.gain.gain.setValueAtTime(1, from);
      speech.gain.gain.linearRampToValueAtTime(0, to);

      for (const [source, start] of speech.clips) {
        if (start < to) {
          source.stop(to);
        } else {
          release(speech, source);
          source.stop();
        }
      }

      cursor = Math.max(to, speech.start);
    },

    stop() {
      for (const speech of speeches) {
        for (const source of speech.clips.keys()) {
          release(speech, source);
          source.stop();
        }
      }

      analyser.disconnect();
      cursor = 0;
    },

    getOutputVolume() {
      const levels = voice();
      let sum = 0;

      for (const level of levels) sum += level;

      return levels.length === 0 ? 0 : sum / (255 * levels.length);
    },

    getOutputByteFrequencyData: voice,
  };
}
