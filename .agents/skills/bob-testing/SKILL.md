---
name: bob-testing
description: Select and run deterministic Bob Platform tests, reproduce bugs and check quality for changed TypeScript and React functions.
---

# Verify a code change

Record the baseline for the affected scope. Write or update a focused test and observe the expected failure first. Implement the smallest fix and run it again. Assert observable behavior. Inject dependencies instead of mocking modules. Preserve a regression case for a reproduced bug.

## Choose checks

Verify the commands in [package.json](../../../package.json) and prerequisites in the [README](../../../README.md).

| Scope                                    | Check                                                                                                                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules, API contracts and adapters        | Run a focused Vitest file, for example `npm test -- tests/api.test.ts`. Include denied access and invalid input.                                                       |
| Application code                         | `npm run check` runs type checking, ESLint, Vitest and the production build. Use `npm run coverage` for V8 coverage.                                                   |
| Stores and migrations                    | `npm run test:postgres` uses [a temporary database](../../../tests/postgres-setup.ts). Use a local test server with permission to create and drop that database.       |
| Account isolation, retries and revisions | `npm run smoke` against a running demo with an isolated database.                                                                                                      |
| Critical UI flows                        | `npm run e2e` runs Playwright against the demo. Verify the affected flow in a browser.                                                                                 |
| Model adapter and delegation             | Exercise [provider](../../../tests/provider.test.ts) and [subagent](../../../tests/subagents.test.ts) tests. See [bob-evals](../bob-evals/SKILL.md) for live behavior. |

## Quality review

Check the available commands and configuration for complexity, duplication and mutation testing before running them. Use `crapper`, `dryer` and `mutator` or project equivalents when available. Report unavailable checks. Installing tools requires separate scope.

- Calculate cyclomatic complexity for each changed function. Report values above 5 before continuing and suggest a refactor. Get approval before refactoring.
- Require CRAP below 12 for new and modified functions, including TSX. With complexity C and function coverage fraction f, compute `C² × (1 − f)³ + C`. Without coverage, report `C²` as an estimate and leave the measured check open.
- Require mutation testing for permissions, calculations and business rules. Cover real behavioral gaps and explain equivalent survivors. Never lower thresholds, exclude code or retry a flaky test until it passes.

Repeat affected checks after fixes. Report commands, before and after results, missing evidence and unrelated debt separately. For documentation-only changes, validate the changed references, skill metadata and examples. Code metrics apply only to changed functions.
