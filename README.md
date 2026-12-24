# Quota Switch · 0.4.0 development

A standalone Hermes Desktop status-bar popover for OpenAI Codex login priority. No sidebar or page. English/Korean follows the browser locale unless overridden. A star marks priority zero, not the account serving a turn. The pool strategy is not modified.

## Settings / 설정

Open GPT ▴ → Settings. Choose automatic, English or Korean UI, preferred name or compact status, and a visual warning at 10%, 20% (default), 30% or off. A warning indicates a low returned window, not necessarily the starred login. Local aliases save on blur or Enter, and clearing restores the original label. Settings use plugin-local Desktop storage keyed by connection and profile; aliases use entry IDs, never rename credentials and are not sent to the CLI. Do not put secrets in aliases.

하단 GPT ▴ → 설정에서 언어, 상태바 표시, 잔여량 경고 기준과 별명을 바꿀 수 있습니다. 별명 입력 후 Enter를 누르면 이 기기에 저장됩니다. 별표는 우선순위이며 경고는 조회된 한도에만 해당합니다.

## Codex limits

If `hermes usage --help` advertises the proposed `--all-logins` flag, the popover requests batch JSON, joins on the exact pool entry ID, and shows account-scoped windows only. Missing or unavailable rows never inherit a sibling’s quota. The preferred weekly percentage is shown only when matched. This capability is experimental and not present in stock 1.1.0.

Otherwise the popover calls `hermes usage --provider openai-codex --json` through the focused profile route. Hermes resolves one login and may refresh its authorization. The plugin does not receive tokens. Weekly and Session limits are displayed separately from the priority list, with local reset times. The account is unidentified; these are neither combined limits nor necessarily priority zero. React Query requests a five-minute refresh while visible. Refresh retries both queries. A failed usage query hides stale percentages without hiding the account list.

## Local verification (Hermes 1.1.0)

- `node --check desktop/plugin.js`
- `node --test test.cjs` — fixtures only, no live writes
- `hermes plugins validate . --require-sdk` — desktop-only; no Python capability probe

## Boundaries

The focused connection/profile must resolve to exactly one matching route. Uses `cli.exec` with argv for `usage --provider openai-codex --json`, `auth list openai-codex` and, only on selection, `auth priority openai-codex <id> 0`. Checks pool order before and after the change. Checks the Desktop busy map, not remote jobs. No token reads, telemetry, or local credential files. Labels may be sensitive; do not post real screenshots or raw CLI output. Unsupported CLI layouts, numeric-only target IDs or ambiguous entries block switching. Read/check/write is not atomic.

## Release gates

Test in a disposable Desktop profile first, including non-default routes, no connection, account changes, lock states and rollback. Resolve numeric target ambiguity and locale compatibility. Investigate a supported per-login quota API; never duplicate a provider-wide reading across accounts. Mobile commands, live switching verification and publication remain out of scope for this build. No Marketplace submission yet.
## Browser compatibility tests

From the project root with Node 24, Chrome and Edge installed, run:

```sh
npm ci --prefix qa --ignore-scripts
node qa/browser.cjs
```

The test bundles the actual renderer in memory against React, Radix Popover and React Query. A synthetic host supplies test accounts only. Chrome and Edge each run at 320 and 1024 px. The suite checks opening, warnings, language, alias persistence across reopening, work lock, a simulated priority change and horizontal fit. It does not exercise Electron or change a real account. Duplicate display labels are numbered locally. Numeric-only target IDs are disabled until the CLI offers unambiguous selection.