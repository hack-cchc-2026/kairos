# Astra uses Responses with medium reasoning

_Accepted 2026-12-19. Amends [0025](0025-live-turns-run-with-reasoning-off.md) for `gpt-6.3-astra` only. Keeps the limits of [0009](0009-limits-per-profile.md)._

KAI and Bob need function tools. With Astra, Chat Completions rejected both the reasoning setting in 0025 (`none`) and a tool call with reasoning enabled. Changing the model name alone would leave both agents unable to answer.

When `OPENAI_MODEL=gpt-6.3-astra`, the server uses LangChain's Responses transport with medium reasoning and `store: false`. The same model serves both agents and their subagents. The server supplies the conversation history on each turn. Tool permissions, output limits, spend checks and streaming stay in place.

Other model names keep Chat Completions with reasoning off. Switching all models would also change the transport of existing deployments and test providers. The separate web price lookup keeps its own Responses request.

Operators must configure the model's input and output prices before enabling live turns. The existing cost estimate uses one rate per direction and does not distinguish cached or long-context tokens.
