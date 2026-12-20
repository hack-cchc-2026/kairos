import { expect, it } from "vitest";
import bob from "../agent_configs/bob.json";
import kai from "../agent_configs/kai.json";

it.each([
  ["Bob", bob, "EeB79JF6GSvSLvGTzOw6"],
  ["KAI", kai, "EeB79JF6GSvSLvGTzOw6"],
] as const)(
  "keeps the calibrated private Mini profile for %s",
  (_, preset, voiceId) => {
    expect(preset).toMatchObject({
      conversation_config: {
        realtime_model: "eleven_realtime_v1_mini",
        agent: {
          language: "es",
          prompt: { max_tokens: 180, timezone: "America/Santiago" },
        },
        tts: {
          voice_id: voiceId,
          model_id: "eleven_flash_v2_5",
          stability: 0.5,
          similarity_boost: 0.8,
          speed: 0.94,
          agent_output_audio_format: "pcm_24000",
        },
        turn: {
          turn_eagerness: "eager",
          turn_timeout: 6,
          silence_end_call_timeout: 30,
          interruption_ignore_terms: ["ajá", "mhm"],
        },
        conversation: {
          max_duration_seconds: 600,
          client_events: expect.arrayContaining([
            "audio",
            "interruption",
            "vad_score",
            "user_transcript",
          ]),
        },
      },
      platform_settings: {
        auth: { enable_auth: true },
        privacy: {
          record_voice: false,
          retention_days: 0,
          delete_transcript_and_pii: true,
          user_memory: { enabled: false },
        },
      },
    });
  },
);

it("gives KAI exactly Bob's voice settings", () => {
  expect(kai.conversation_config.tts).toStrictEqual(
    bob.conversation_config.tts,
  );
});
