# Bob uses Eleven Realtime v1 Mini for voice calls

_Proposed for [#72](https://github.com/kairos-engineering/bob-platform/issues/72). Extends [0007](0007-hono-api-inside-nextjs.md) and [0010](0010-two-agents-selected-by-account-role.md)._

## Decision

Give Bob one voice at `/voz`. The listening trials led to a preference for Eleven Realtime v1 Mini. A short latency sample cannot establish which model is fastest. Keep the comparison screen and its other providers out of the product.

The [preset](../../agent_configs/bob.json) records the private agent's settings. ElevenLabs runs the published agent by ID. Changing the file alone does not change a call. In [Realtime mode](https://elevenlabs.io/docs/eleven-agents/customization/realtime-models), ElevenLabs manages the underlying language, speech and recognition models. The preset specifies the voice, delivery, timing and audio formats.

## How Bob should sound

- **Tone.** Use Andrés, a male Chilean Spanish voice. Speak as a calm colleague. Give the useful detail first. If something is missing, ask for that detail without blaming the person. Use their name sparingly and only after an introduction.
- **Cadence.** Slow the delivery to 0.94× and shorten the answer. Aim for one sentence of about fifteen words. Add a second sentence when the next step would otherwise be unclear. Keep the agent's 180-token limit as a ceiling.
- **Intonation.** Keep stability at 0.5, similarity at 0.8 and gain at 0 dB. Use punctuation to separate a statement from a question. Listen for warmth in the delivery. Avoid stock praise, long greetings and repeated summaries. For example, “Para responderte necesito ver los requisitos. ¿Tienes las bases a mano?” These settings guide the voice. They cannot guarantee a particular pitch contour.
- **Listening.** Keep background voice detection on. Use ChileCompra, Mercado Público, licitación, UF and IVA as recognition hints. When a number is unclear, ask for the number and keep the rest of the request. Replace a corrected fact without restarting the conversation.
- **Pauses.** Use eager turn detection, a six-second turn timeout and no automatic filler. If the person asks for time, use `skip_turn`. The call ends after 30 seconds of silence or ten minutes total. A 300 ms delay on the screen keeps a short gap inside Bob's sentence from flashing “Tu turno”.
- **Interruptions.** Ignore “ajá” and “mhm” as interruptions. For a correction, use the 24 kHz audio stream and character timings to finish the current word within 350 ms. Fade over up to 40 ms at a known boundary. If the boundary is missing or too far away, fade immediately within the same cap. Ending the call stops playback immediately.
- **Acknowledgments.** A quiet “ajá”, “claro” or “entiendo” can play when speech resumes after a 150 to 550 ms breath. Require six seconds of speech, at most one cue per turn and 45 seconds between cues. The clips use 35% gain and yield to Bob. They signal listening only. They do not confirm an amount or approve a decision. Replace all three clips if the voice changes.

## Access and data

The browser requests a signed URL from the same origin. The server selects one configured private agent. Only local development on loopback allows an anonymous trial. Elsewhere a supplier session is required. The browser streams audio directly to ElevenLabs. The call has no access to workspace documents, chat memory or actions. It creates no chat thread, transcript or recording in this application.

Mini uses standard retention with deletion set to zero days. Recording, persistent sessions and user memory are off. This is distinct from ElevenLabs Zero Retention Mode. Calls use separate ElevenLabs credits even in chat demo mode. The chat spending cap does not cover them. Limit the private agent to one concurrent call and disable bursting. Set a provider budget before rollout.

## Listening checks before rollout

Use synthetic facts and a quiet room first. Repeat with a distant conversation in the background. Listen for the following behavior.

| Say or do                                                                     | Listen for                                                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| “¿Qué necesito para saber si puedo postular?”                                 | A short answer or one focused question, with a gentle ending.                        |
| “Son doce equipos para Valparaíso.” Then interrupt Bob with “Perdón, quince”. | The voice fades or finishes the word. Bob keeps Valparaíso and uses fifteen.         |
| “Dame un momento.” Pause briefly, then continue.                              | Silence during the pause. No second greeting.                                        |
| Speak for a minute with several breaths.                                      | Occasional quiet acknowledgments. No cue on every pause.                             |
| Give an unclear price while another voice is audible.                         | Bob checks the uncertain amount without inventing a currency or losing the location. |
