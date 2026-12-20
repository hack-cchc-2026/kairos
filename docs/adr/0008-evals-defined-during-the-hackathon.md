# Evals are defined during the hackathon

_Accepted 2026-12-18. Narrows [0006](0006-posthog-traces-for-agent-turns.md)._

The platform ships without model evaluations. Cases, metrics and acceptance thresholds are defined during the hackathon, once each agent has a concrete task to measure. PostHog traces stay. The tests of the application and of the agent adapter stay, and they run against a simulated model.

Evaluating the live model against synthetic cases before the task existed would have measured a specialization we had not chosen yet.
