import { describe, expect, it } from "vitest";
import { hear } from "@/hooks/primitives/use-bob-waveform";

const microphone = Uint8Array.of(40, 20);
const speaker = Uint8Array.of(200, 100);
const meter = {
  getInputVolume: () => 0.1,
  getInputByteFrequencyData: () => microphone,
  getOutputVolume: () => 0.7,
  getOutputByteFrequencyData: () => speaker,
};

describe("hear", () => {
  it("follows the microphone on the user's turn", () => {
    expect(hear(meter, false)).toEqual({
      voice: "you",
      volume: 0.1,
      frequency: microphone,
    });
  });

  it("follows Bob's audio while Bob speaks", () => {
    expect(hear(meter, true)).toEqual({
      voice: "bob",
      volume: 0.7,
      frequency: speaker,
    });
  });
});
