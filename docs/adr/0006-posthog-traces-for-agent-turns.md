# PostHog traces for agent turns

_Accepted 2026-12-18. Extends [0002](0002-one-durable-history.md) and [0003](0003-profile-boundary.md)._

PostHog records the path of every admitted turn: when the model was called, which tool ran, how long each step took and whether it failed. A turn is identified by its run ID. We chose PostHog over MLflow so that nobody has to operate a tracing server during the hackathon, and so that profile versions can be compared from TypeScript.

Accounts, conversations, instructions, tool arguments, tool results, documents, account notes and exceptions stay out of telemetry. History and authorization remain in PostgreSQL. A PostHog outage can lose traces and must never stop the chat.

## Considered options

MLflow. Reconsider it if traces must stay inside our own infrastructure or the platform has to work offline.
