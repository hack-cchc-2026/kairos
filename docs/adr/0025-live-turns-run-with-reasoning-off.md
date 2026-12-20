# Live turns run with reasoning off

_Accepted 2026-12-19._

Both agents call the model through LangChain's `ChatOpenAI`, which speaks the chat completions API, and give it function tools. On chat completions, gpt-6-luna answers 400 to any request that carries function tools while reasoning is on. No live turn could run, for KAI or for Bob.

Live turns send `reasoning_effort: "none"`. LangChain sends it only to models it treats as reasoning models, so another model configured in `OPENAI_MODEL` gets no such field.

The web price search is a separate call to the Responses API and keeps the model's default reasoning, since it carries no function tools.

## Considered options

- Move the agents to the Responses API, where gpt-6-luna takes function tools with reasoning on. Rejected for now: the test model emulates chat completions, and both agents would change their transport at once. It stays the way to bring reasoning back.
- A reasoning level per profile or per environment. Rejected because gpt-6-luna refuses every level but none with function tools on chat completions.

## Consequences

The agents answer without a reasoning pass. Their structure carries what reasoning would: each subagent has one task and its own tools, and code computes verdicts, totals and checks.
