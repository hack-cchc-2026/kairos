# Bob Platform development skills

Read [bob-standards](.agents/skills/bob-standards/SKILL.md) before editing or reviewing this repository. For a question, read the relevant guidance and keep the checkout unchanged. Open each skill below that applies to the task. The links work even without a skill manager.

| When the task involves                                           | Read                                                           |
| ---------------------------------------------------------------- | -------------------------------------------------------------- |
| Hono routes, use cases, domain rules or tool entry points        | [bob-backend](.agents/skills/bob-backend/SKILL.md)             |
| PostgreSQL, Drizzle, stores or migrations                        | [bob-database](.agents/skills/bob-database/SKILL.md)           |
| Next.js screens, React components, accessibility or UI copy      | [bob-frontend](.agents/skills/bob-frontend/SKILL.md)           |
| KAI or Bob profiles, prompts, tools, delegation or memory        | [bob-agents](.agents/skills/bob-agents/SKILL.md)               |
| Better Auth, permissions, file handling or external effects      | [bob-security](.agents/skills/bob-security/SKILL.md)           |
| Server logs, PostHog traces, cost or telemetry privacy           | [bob-observability](.agents/skills/bob-observability/SKILL.md) |
| Code changes, bug fixes, test selection or quality checks        | [bob-testing](.agents/skills/bob-testing/SKILL.md)             |
| Measuring model capabilities or investigating a model regression | [bob-evals](.agents/skills/bob-evals/SKILL.md)                 |
| Preparing or reviewing any PR, or editing the changelog          | [bob-changelog](.agents/skills/bob-changelog/SKILL.md)         |

For example, when a tool writes an Oferta, read the agent, backend, database, security and testing skills. Follow the eval guidance if you also need to measure how the model uses the tool.

When available, use `vstack:how` for code questions, `vstack:tdd` and `vitest` for tests, `shadcn` for UI primitives and `better-auth-best-practices` for authentication. The repository skills contain the project rules.

## Changelog

Before opening a PR, update [CHANGELOG.md](CHANGELOG.md#unreleased) under `[Unreleased]` in the same PR for every change visible to users, operators or developers. Describe the impact and link the issue. If nothing observable changes, explain why in the PR description.

During review, flag a missing required entry as blocking. Use the `changelog` skill when available alongside the repository rules in `bob-changelog`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
