# Quota Switch · 0.2.0 development

A standalone Hermes Desktop status-bar popover for OpenAI Codex login priority. No sidebar or page. English/Korean follows the browser locale. A star marks priority zero, not the account serving a turn. The pool strategy is not modified.

## Codex limits

The popover calls `hermes usage --provider openai-codex --json` through the focused profile route. Hermes resolves one login and may refresh its authorization. The plugin does not receive tokens. Weekly and Session limits are displayed separately from the priority list, with local reset times. The account is unidentified; these are neither combined limits nor necessarily priority zero. React Query requests a five-minute refresh while visible. Refresh retries both queries. A failed usage query hides stale percentages without hiding the account list.

## Local verification (Hermes 1.1.0)

- `node --check desktop/plugin.js`
- `node --test test.cjs` — fixtures only, no live writes
- `hermes plugins validate . --require-sdk` — desktop-only; no Python capability probe

## Boundaries

The focused connection/profile must resolve to exactly one matching route. Uses `cli.exec` with argv for `usage --provider openai-codex --json`, `auth list openai-codex` and, only on selection, `auth priority openai-codex <id> 0`. Checks pool order before and after the change. Checks the Desktop busy map, not remote jobs. No token reads, telemetry, or local credential files. Labels may be sensitive; do not post real screenshots or raw CLI output. Unsupported CLI layouts, numeric-only target IDs or ambiguous entries block switching. Read/check/write is not atomic.

## Release gates

Test in a disposable Desktop profile first, including non-default routes, no connection, account changes, lock states and rollback. Resolve numeric target ambiguity and locale compatibility. Investigate a supported per-login quota API; never duplicate a provider-wide reading across accounts. Mobile commands, live switching verification and publication remain out of scope for this build. No Marketplace submission yet.