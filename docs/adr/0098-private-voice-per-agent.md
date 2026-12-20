# Route voice calls by account role

_Proposed for [#72](https://github.com/kairos-engineering/bob-agent/issues/72). Extends [0050](0050-bob-voice.md) and [0010](0010-two-agents-selected-by-account-role.md)._

The [demo accounts](0090-hosted-demo-has-two-operator-provisioned-accounts.md) already identify the agent through their roles. Use the authenticated buyer's KAI agent or the supplier's Bob agent for each call. The browser sends the expected agent so the server can reject a stale screen after a change of account. Only a local development trial can use Bob anonymously. Never substitute Bob for KAI when the configuration is missing.

KAI uses Catalina, a female Chilean Spanish voice, with the same timing, audio, interruption, call limits and privacy settings as Bob. The greeting, role, recognition hint and short listening cues match each agent. The server holds distinct private agent IDs. Each agent can request a signed URL while the other has a request in progress.
