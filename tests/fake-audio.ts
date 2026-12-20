const pcmRate = 24000;

class FakeParam {
  private events: { at: number; value: number; linear: boolean }[] = [];

  setValueAtTime(value: number, at: number) {
    this.events.push({ at, value, linear: false });
  }

  linearRampToValueAtTime(value: number, at: number) {
    this.events.push({ at, value, linear: true });
  }

  at(time: number) {
    let before = { at: 0, value: 1 };

    for (const event of this.events.toSorted((a, b) => a.at - b.at)) {
      if (event.at > time) {
        return event.linear
          ? before.value +
              ((event.value - before.value) * (time - before.at)) /
                (event.at - before.at)
          : before.value;
      }

      before = event;
    }

    return before.value;
  }
}

class FakeNode {
  output: FakeNode | undefined;

  connect(node: FakeNode) {
    this.output = node;
    return node;
  }

  disconnect() {
    this.output = undefined;
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeAnalyser extends FakeNode {
  fftSize = 2048;
  frequencyBinCount = 1024;

  constructor(private context: FakeContext) {
    super();
  }

  getByteFrequencyData(array: Uint8Array) {
    array.fill(Math.round(this.context.level(this) * 255));
  }

  getByteTimeDomainData(array: Uint8Array) {
    array.fill(128 + Math.round(this.context.level(this) * 127));
  }
}

class FakeBuffer {
  data: Float32Array;

  constructor(
    length: number,
    public sampleRate: number,
  ) {
    if (length < 1) throw new RangeError("NotSupportedError");

    this.data = new Float32Array(length);
  }

  get duration() {
    return this.data.length / this.sampleRate;
  }

  copyToChannel(source: Float32Array) {
    this.data.set(source);
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  begin = Infinity;
  end = Infinity;
  ended = false;
  onended: (() => void) | null = null;

  constructor(private context: FakeContext) {
    super();
  }

  start(at = 0) {
    this.begin = Math.max(at, this.context.currentTime);
    this.end = this.begin + (this.buffer?.duration ?? 0);
  }

  stop(at = 0) {
    if (this.begin === Infinity) throw new Error("InvalidStateError");

    this.end = Math.min(this.end, Math.max(at, this.context.currentTime));
  }

  sample(time: number) {
    if (!this.buffer || time < this.begin || time >= this.end) return 0;

    const index = Math.floor((time - this.begin) * this.buffer.sampleRate);
    return this.buffer.data[index];
  }

  finish(time: number) {
    if (this.ended || this.end <= this.begin || time < this.end) return;

    this.ended = true;
    this.onended?.();
  }
}

export class FakeContext {
  ms = 0;
  sampleRate = 48000;
  closed = false;
  destination = new FakeNode();
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  analysers: FakeAnalyser[] = [];

  get currentTime() {
    return this.ms / 1000;
  }

  async resume() {}

  async close() {
    this.closed = true;
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    return new FakeBuffer(length, sampleRate);
  }

  createBufferSource() {
    const source = new FakeSource(this);
    this.sources.push(source);
    return source;
  }

  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }

  createAnalyser() {
    const analyser = new FakeAnalyser(this);
    this.analysers.push(analyser);
    return analyser;
  }

  private audible(node: FakeNode | undefined, through?: FakeNode): boolean {
    if (!node) return false;
    if (node === this.destination) return through === undefined;

    return this.audible(node.output, node === through ? undefined : through);
  }

  level(through?: FakeNode) {
    const time = this.currentTime;
    let sum = 0;

    for (const source of this.sources) {
      const gain = this.gains.find((node) => node === source.output);
      if (!gain || !this.audible(gain.output, through)) continue;

      sum += source.sample(time) * gain.gain.at(time);
    }

    return sum;
  }

  listen(ms: number) {
    const heard: number[] = [];

    for (let i = 0; i < ms; i++) {
      heard.push(this.level());
      this.ms += 1;

      for (const source of this.sources) source.finish(this.currentTime);
    }

    return heard;
  }

  connections() {
    return [...this.sources, ...this.gains, ...this.analysers].filter(
      (node) => node.output,
    ).length;
  }
}

export function pcm(ms: number, amplitude: number) {
  const samples = (pcmRate * ms) / 1000;
  const bytes = Buffer.alloc(samples * 2);

  for (let i = 0; i < samples; i++) {
    bytes.writeInt16LE(Math.round(amplitude * 32768), i * 2);
  }

  return bytes.toString("base64");
}
