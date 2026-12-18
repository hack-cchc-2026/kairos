# Changelog

## [Unreleased]

### Added

- Developers can [set upload, document and execution limits per profile](README.md#configure-profile-limits). The chat reflects the configured message and attachment limits. Existing defaults are unchanged.
- Developers can [enable PostHog traces](README.md#inspect-a-turn-in-posthog) to inspect model calls, tool latency and failures without capturing conversation content. [#6]
- Long conversations now retain a bounded summary of older exchanges alongside the eight most recent completed turns. Open “Conversaciones → Memoria” to inspect the excerpts. Full message history remains available. [#4]
- Each user can save, edit, disable or clear preferences shared across their chats. Sharing starts off. Apply the database migration with `npm run db:migrate` before running this version. [#4]

- The public entry page offers email and password registration and sign-in through Better Auth. Each account retains its private conversations across sessions. [#1]
- Conversations stream replies and tool activity. Users can attach text-based PDFs and UTF-8 TXT files and inspect verified excerpts with page references. [#1]
- Users can edit draft titles and text, save revisions and download the current body as TXT. The editor rejects stale saves to protect newer changes. [#1]
- Developers can start locally with PostgreSQL and a built-in simulator, then configure a live model and specialize the agent through instructions and typed tools. [#1]

[#1]: https://github.com/kairos-engineering/bob-agent/issues/1
[#4]: https://github.com/kairos-engineering/bob-agent/issues/4
[#6]: https://github.com/kairos-engineering/bob-agent/issues/6
