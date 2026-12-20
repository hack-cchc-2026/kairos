---
name: bob-standards
description: Apply the shared engineering rules before changing or reviewing Bob Platform. Consult them when a question depends on project conventions.
---

# Working on Bob Platform

Check current behavior in the code and tests. Read the affected context in the [glossary](../../../GLOSSARY.md) and read the relevant [architecture decisions](../../../docs/adr/). Use [DESIGN.md](../../../DESIGN.md) for UI decisions. Select the relevant skills from [AGENTS.md](../../../AGENTS.md).

- If a request conflicts with a standard, accepted ADR or glossary term, cite both sides and wait for the engineer's decision before implementing it. In review, flag violations as blocking.
- Apply the rules to new and changed work. Record unrelated pre-existing debt separately. Leave unrelated cleanup out of the change.
- Record every system behavior change in a new ADR with an unused number. Link prior decisions and explain what changes and why. Preserve accepted records, names and numbers.
- Write code, identifiers and commits in English. Use the domain's Spanish terms in the product. Use Chilean tuteo when addressing users in Spanish.

## TypeScript

Use strict types and inference. Validate untrusted input with Zod at entry and pass the inferred value onward. Never use `any`. Do not use `unknown` or `object` parameters or returns, open dictionaries, unsafe operations or non-null assertions. Keep caught values `unknown`. Do not narrow with runtime `typeof` or reflective access. Reserve `instanceof` for errors and exceptions.

Use type-only imports and exhaustive union switches. Avoid chained casts, widening and casting back, and wrappers that only cast. Document the proof for an unavoidable assertion with `SAFETY:`. Never silence lint or use `@ts-ignore`. Explain any necessary `@ts-expect-error`.

Own every promise, handle rejection and throw only errors. Never use `eval`. Use strict equality and explicit objects. Replace conditional spreads, chained `filter().map()` and accumulator copies with a single pass where applicable. Use `Set.has` for repeated membership checks.

Check these rules in review. The Next.js ESLint configuration only enforces part of this standard.

## Server diagnostics

When adding or reviewing logs and traces, follow [bob-observability](../bob-observability/SKILL.md). Use the shared PostHog client and one structured summary per operation. Check that the fields exclude private data and that delivery failures leave the response intact.

## Deliver a change

Start a fresh issue branch from updated main. Write the failing test first and follow [bob-testing](../bob-testing/SKILL.md) for code changes. Use conventional commits with the issue number.

Apply [bob-changelog](../bob-changelog/SKILL.md) before opening or reviewing a PR. Update [Unreleased](../../../CHANGELOG.md#unreleased) in the same PR for observable changes. Otherwise explain the omission in the PR description. A missing required entry blocks approval.

Push the working branch and open a PR with the problem, solution, linked issue, observed evidence and missing checks. Never push to main, merge or enable auto-merge.
