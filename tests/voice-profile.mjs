import assert from "node:assert/strict";
import test from "node:test";
import bob from "../agent_configs/bob.json" with { type: "json" };
import kai from "../agent_configs/kai.json" with { type: "json" };

const key = process.env.ELEVENLABS_API_KEY;
const profiles = [
  { name: "Bob", id: process.env.ELEVENLABS_REALTIME_AGENT_ID, preset: bob },
  {
    name: "KAI",
    id: process.env.ELEVENLABS_KAI_REALTIME_AGENT_ID,
    preset: kai,
  },
];

for (const { name, id, preset } of profiles) {
  test(`the private Mini agent matches ${name}'s voice and privacy settings`, async () => {
    assert.ok(key && id, "Set the ElevenLabs key and private Mini agent ID.");
    assert.equal(
      preset.conversation_config.realtime_model,
      "eleven_realtime_v1_mini",
    );
    const response = await fetch(
      "https://api.elevenlabs.io/v1/convai/agents/" + encodeURIComponent(id),
      { headers: { "xi-api-key": key }, signal: AbortSignal.timeout(10000) },
    ).catch(() => assert.fail("Could not reach ElevenLabs."));
    assert.ok(
      response.ok,
      `Agent settings unavailable (HTTP ${response.status}).`,
    );
    const agent = await response.json();
    compare(agent, preset, name);
  });
}

function compare(agent, preset, name) {
  for (const section of ["conversation_config", "platform_settings"]) {
    for (const [field, expected] of Object.entries(preset[section])) {
      try {
        assert.partialDeepStrictEqual(agent[section]?.[field], expected);
      } catch {
        assert.fail(
          `Check ${section}.${field} in ElevenLabs against ${name}'s preset.`,
        );
      }
    }
  }
}
