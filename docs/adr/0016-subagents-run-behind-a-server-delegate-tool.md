# Subagents run behind a server delegate tool

_Accepted 2026-12-19. Implements [0014](0014-one-subagent-per-responsibility.md) on the engine from [0010](0010-two-agents-selected-by-account-role.md)._

Each agent profile declares its subagents with a name, a description, instructions, a tool list and limits. The orchestrator gets one `delegate` tool whose `subagent` argument only accepts the declared names. The server runs the chosen subagent as a LangChain agent built for that turn. Its report returns to the orchestrator as the tool result, and only the orchestrator's text reaches the person.

The same middleware guards the orchestrator and every subagent. It offers the model only the actor's own tools and rejects any other call, which fails the turn. Delegation, drafts and the built-in Deep Agents tools are not on any subagent list, so a subagent cannot call another subagent. Each subagent has its own model and tool budget per turn. The engine passes the caller, agent and subagent, in the context of every tool call. Tools never read it from model arguments.

The trace nests each subagent's model calls and tool spans under the span of the delegation that started it. Every event names its actor: `kai`, `bob` or the subagent.

## Considered options

- The `subagents` option of Deep Agents with its built-in `task` tool. It always adds a `general-purpose` subagent and gives every subagent the filesystem tools. Its description would offer the model a subagent that the server then has to refuse.
- Letting a denied call return an error to the model so it can retry. Rejected because the model never sees a tool outside its list, so a call to one signals a fault or an injected instruction.

## Consequences

A subagent starts with only its task and the index of the conversation's files. It does not see the conversation history.
