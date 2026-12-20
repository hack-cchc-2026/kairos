---
name: bob-agents
description: Change or review KAI and Bob profiles, prompts, delegation, tool contracts, execution limits and memory in the shared agent engine.
---

# Profiles and tools

Start with the [profiles](../../../src/profile/index.ts) and the relevant instructions for [KAI](../../../src/profile/kai/instructions.md) or [Bob](../../../src/profile/bob/instructions.md). Version instructions with the code. For Spanish replies use Chilean tuteo and preserve the [domain vocabulary](../../../GLOSSARY.md).

1. Keep the engine shared. The server selects KAI for a buyer and Bob for a supplier. Only these orchestrators speak to the person. Keep one responsibility per [subagent](../../../docs/adr/0014-one-subagent-per-responsibility.md).
2. Register tools with [defineTool](../../../src/profile/schemas.ts). Validate inputs and outputs with Zod. Pass the abort signal onward. Use the engine's caller and the same [use case](../bob-backend/SKILL.md) as the HTTP entry point.
3. Enforce the actor's tool list when offering tools and dispatching them. Fail a forbidden call. Only the orchestrator can delegate. A subagent starts with its task and file index and returns its report to the orchestrator. See [ADR 0016](../../../docs/adr/0016-subagents-run-behind-a-server-delegate-tool.md).
4. Apply server-side [limits](../../../src/profile/limits.ts) and the original turn deadline. Preserve each actor's call budget. Keep PostgreSQL as the sole durable history. Keep summaries local to a conversation and include account notes only with [opt-in](../../../docs/adr/0005-conversation-summaries-and-opt-in-account-notes.md). Only the person can edit those notes.

For model calls, tools and delegations, follow [bob-observability](../bob-observability/SKILL.md). Record each step under the existing turn trace. The stream completion callback owns the single turn log.

## Domain checks

Separate claims from suggestions. Preserve edits and record missing data as a Pendiente with its responsible role. Verify cited excerpts against the authorized file and page. Apply [part ownership and publication rules](../../../docs/adr/0018-tender-and-offer-parts-and-publishing-rules.md) on the server. KAI publishes and Bob submits. Neither orchestrator writes document parts.

Keep the published format intact. Bob builds its own [APU](../../../docs/adr/0012-unit-price-analysis-for-both-agents.md) and must obtain the person's price confirmation before sending. Test permitted and denied actions with a simulated model. Use [bob-evals](../bob-evals/SKILL.md) to assess model behavior.
