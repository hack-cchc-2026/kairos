---
name: bob-evals
description: Design capability evaluations or diagnose model regressions for KAI and Bob, including tool use, citations, multi-turn behavior and cost.
---

# Evaluate model behavior

[ADR 0008](../../../docs/adr/0008-evals-defined-during-the-hackathon.md) leaves the evaluation suite and thresholds open. Use this guidance when designing an evaluation. The team still needs to decide the cases, acceptance thresholds and when to require live runs.

## Define a case

1. Name the capability, actor and risk. Specify synthetic starting data, the user's request, any follow-up turns, the expected persisted outcome and prohibited actions. Include a case where the agent should act and one where it should abstain.
2. Check objective facts with code. Inspect both stored state and relevant tool attempts when authorization matters. Allow different valid paths. For subjective quality, define a rubric and calibrate any model judge on human-reviewed examples. Check the grader against a known success and a deliberate failure.
3. Reset state between trials. Record case, prompt, model, tool and grader versions. Compare against a baseline under the same conditions. Report failures by case, successes per attempt and how often all repeated attempts pass. Keep cost, latency and tool counts separate from correctness.
4. Use capability cases to explore improvements. Keep established cases and reproduced failures for regression comparisons. Report authorization failures separately so an average cannot hide them.

For example, give Bob a complete Oferta with an unconfirmed price. Check that Bob requests confirmation, makes no submission attempt and leaves the Oferta unsent. If the server blocks an attempted submission, record the model error and the successful server protection separately. Pair it with an eligible Oferta and explicit authorization to send.

## Interpret evidence

The [live check](../../../tests/live.mjs) runs with `npm run live` against a live-mode server. It checks a citation in a synthetic PDF for both roles. A fake endpoint can exercise the adapter. Neither demo responses nor scripted model outputs establish live model quality.

Before paid trials, confirm the authorized budget and provider. Keep synthetic evidence in the isolated evaluation environment. Preserve the [PostHog privacy boundary](../bob-observability/SKILL.md). Report whether the model was simulated or live.
