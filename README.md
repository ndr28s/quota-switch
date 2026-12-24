# Quota Switch · 0.11.1 beta

A Hermes Desktop status-bar popover for OpenAI Codex login priority. No sidebar or page. Auto uses Korean for Korean locales and English everywhere else. Choose English or Korean in Settings to override it. Reset times use your local time zone. A star marks priority zero, not the account serving a turn. The pool strategy is not modified.

## Install, upgrade or remove

Optional Windows helper for **new default-profile installs only** (Python 3.12+, trusted Hermes CLI). Get `setup_zip.py` separately from the publisher. Run `python setup_zip.py Quota-Switch-0.11.1-Windows-Beta.zip` first. Verify the destination, quit Desktop, then repeat with `--install`. This checks a pinned ZIP digest and refuses existing packages or mirrors. It only copies files. Follow INSTALL.txt for enablement. Do not use for updates or custom Desktop homes. For an isolated QA run set `QS_BETA_ZIP` to the absolute ZIP path and `TMPDIR` to a writable scratch directory before `python qa/test_setup_zip.py`.

Follow [INSTALL.txt](INSTALL.txt) on the gateway host. **Do not install over a personal build.** The backend and Desktop renderer can share the distribution ID even when customized. Check both locations against the old trusted package before changing either. Never merge folders. Back up verified releases outside discovery roots; restore the previous folder and enabled state to roll back. Desktop can share its renderer across profiles.

## Private chat commands (beta)

Use `/qsquota` or `/qsquota en` for English and `/qsquota ko` for Korean. Reset times in chat are UTC, not the Desktop time zone. Only the provider-selected account is queried; the public SDK does not identify the login. The command reads limits only, never switches logins, and does not return account labels or raw provider responses. Only use in a private Hermes chat. Shared messaging integrations are not supported. The result can be retained in chat history.

Install the **full plugin on the gateway host** as described in INSTALL.txt. A Desktop-only copy cannot add a chat command. Mobile requires a client that forwards custom slash commands to that gateway. Phone compatibility is not yet verified.

## Settings

Open GPT ▴ → Settings. Choose a preferred name or compact status, and set a visual warning at 10%, 20% (default), 30% or off. A warning indicates a low returned window, not necessarily the starred login. Local aliases save on blur or Enter, and clearing restores the original label. Settings use plugin-local Desktop storage keyed by connection and profile; aliases use entry IDs, never rename credentials and are not sent to the CLI. Do not put secrets in aliases.

Choose **Set preferred** to move a login to priority 0. Quota Switch re-reads the order and names the verified login using its local display name. This does not identify or replace the login serving the current session. If verification fails, refresh and check the order before retrying.

In a trusted, single-user private chat, `/qsswitch` lists saved Codex labels and numbers (not Desktop aliases). Labels may be stored in chat history. Use `/qsswitch N`, check the name and copy the full returned `/qsswitch N confirm CODE` line within 90 seconds in that same chat. Only the latest request is valid. A bare confirmation is rejected. Never forward the code. Numbers follow label order, not priority. This changes the gateway profile's saved priority via the Hermes CLI; it does not move an active turn. The gateway cannot see the Desktop busy indicator: wait for idle before confirming. Do not use on shared gateways. An ambiguous list or unverified profile blocks the change. Check the list again after any error. Requires the full plugin and trusted Hermes CLI on the gateway.

When Desktop reports a busy session, each eligible account shows Busy in red instead of Set preferred. The status bar stays unchanged. Buttons return when idle. You can still refresh limits. This is not a lock on remote jobs.

Under **Settings → Test notification**, switch to another app within five seconds, or choose **Cancel test**. The test requests one silent notification through Hermes without enabling alerts or resetting low-quota warnings. “Test requested” is not proof of delivery. Check Hermes → Settings → Notifications → Plugin notifications and your OS permissions. Hermes can suppress or throttle notifications.

## Codex limits

If `hermes usage --help` advertises the proposed `--all-logins` flag, the popover requests batch JSON, joins on the exact pool entry ID, and shows account-scoped windows only. Missing or unavailable rows never inherit a sibling’s quota. The preferred weekly percentage is shown only when matched. This capability is experimental and not present in stock 1.1.0.

Otherwise the popover calls `hermes usage --provider openai-codex --json` through the focused profile route. Hermes resolves one login and may refresh its authorization. The plugin does not receive tokens. Weekly and Session limits are displayed separately from the priority list, with local reset times. The account is unidentified; these are neither combined limits nor necessarily priority zero. React Query requests a five-minute refresh while visible. Refresh retries both queries. A failed usage query hides stale percentages without hiding the account list.

## Local verification (Hermes 1.1.0)

- `node --check desktop/plugin.js`
- `node --test test.cjs` — fixtures only, no live writes
- `hermes plugins validate . --require-sdk` and `hermes plugins manifest . --check` in an isolated home
- `python qa/lifecycle.py` with Hermes CLI on PATH, Python 3.11+, Git history including `06334cd` and `TMPDIR` set to a writable scratch directory. The test creates a new temporary home, verifies `hermes config path` before installation, refuses existing package or renderer destinations, and exercises fresh install, 0.11.0 → 0.11.1 upgrade, rollback, disable, removal and reinstall. It checks CLI inventory and file bytes, not a release ZIP, Electron mirror sync or a running gateway.
- `python qa/test_chat.py` in a Hermes SDK environment

## Boundaries

The focused connection/profile must resolve to exactly one matching route. Uses `cli.exec` with argv for `usage --provider openai-codex --json`, `auth list openai-codex` and, only on selection, `auth priority openai-codex <id> 0`. Checks pool order before and after the change. Checks the Desktop busy map, not remote jobs. No token reads, telemetry, or local credential files. Labels may be sensitive; do not post real screenshots or raw CLI output. Unsupported CLI layouts, numeric-only target IDs or ambiguous entries block switching. Read/check/write is not atomic.

## Release gates

Test in a disposable Desktop profile first, including non-default routes, no connection, account changes, lock states and rollback. Resolve numeric target ambiguity and locale compatibility. Investigate a supported per-login quota API; never duplicate a provider-wide reading across accounts. Phone verification, live switching verification and publication remain out of scope for this build. No Marketplace submission yet.

## Browser compatibility tests

From the project root with Node 24, Chrome and Edge installed, run:

```sh
npm ci --prefix qa --ignore-scripts
node qa/browser.cjs
```

The test bundles the actual renderer in memory against React, Radix Popover and React Query. A synthetic host supplies test accounts only. Chrome and Edge each run at 320 and 1024 px. The suite checks opening, warnings, automatic language selection and manual overrides, alias persistence across reopening, work lock, a simulated priority change and horizontal fit. It does not exercise Electron or change a real account. Duplicate display labels are numbered locally. Numeric-only target IDs are disabled until the CLI offers unambiguous selection.

Desktop notifications are off by default. Enable them in Settings and allow plugin notifications in Hermes and your OS. While the Desktop plugin is running, it can request one silent notification per low-quota episode per connection and profile. The message excludes account names and percentages. A fresh above-threshold reading rearms it. Delivery depends on away status and OS permissions; there is no phone push or background service.

## Marketplace artwork · sample data only

[Icon](assets/icon.svg) · [Limits](assets/limits.png) · [Busy](assets/busy.png) · [Verified priority](assets/priority.png) · [Settings](assets/settings.png)

These English previews use the renderer in a simulated Desktop host, not a live account. Regenerate with `node qa/browser.cjs --screenshots` after installing QA dependencies. The browser suite mocks notification requests, cancellation, priority verification and a write that leaves the order unchanged.
