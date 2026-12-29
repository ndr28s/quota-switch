# Quota Switch · 1.0.0

Open **GPT** in the Hermes Desktop status bar to check Codex limits and choose which saved login Hermes should prefer.

> **Standard Hermes 1.1.2 shows one unidentified login’s limits.** These are not combined limits and may not belong to the starred login. Comparing limits across logins requires an optional `--all-logins` build. Choosing a preferred login does not move an active chat.

![Quota Switch settings with sample data](assets/settings.png)

A Hermes Desktop status-bar popover for OpenAI Codex login priority. No sidebar or page. Auto uses Korean for Korean locales and English everywhere else. Choose English or Korean in Settings to override it. Reset times use your local time zone. A star marks priority zero, not the account serving a turn. The pool strategy is not modified.

## Install, upgrade or remove

Requires Hermes 1.1.0 or later on a trusted single-user gateway. For Windows, download `Quota-Switch-1.0.0-Windows.zip` from [Releases](https://github.com/ndr28s/quota-switch/releases/tag/v1.0.0), not GitHub’s source archive. Extract outside Hermes. Copy only the inner `quota-switch` directory to the profile’s `plugins` folder following [INSTALL.txt](INSTALL.txt). The final path must be `plugins/quota-switch/plugin.yaml`. This package includes the Desktop component; do not install a second copy.

Optional Windows helper for **fresh default-profile installs only** (Python 3.12+, trusted Hermes CLI): use `setup_zip.py` from the same release. Run `python setup_zip.py Quota-Switch-1.0.0-Windows.zip` first. Verify the destination, quit Desktop, then repeat with `--install`. This checks the ZIP digest and refuses existing packages or mirrors. It only copies files. Follow INSTALL.txt for enablement. Do not use for updates or custom Desktop homes.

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

## Local verification (Hermes 1.1.2)

- `node --check desktop/plugin.js`
- `node --test test.cjs` — fixtures only, no live writes
- `hermes plugins validate . --require-sdk` and `hermes plugins manifest . --check` in an isolated home
- `python qa/lifecycle.py` with Hermes CLI on PATH, Python 3.11+, Git history including `3e0c255` and `TMPDIR` set to a writable scratch directory. Tests fresh install, 0.11.1 → 1.0.0 upgrade, rollback, disable, removal and reinstall in a disposable home.
- `python qa/test_setup_zip.py` with `QS_RELEASE_ZIP` set to the absolute release ZIP path and `TMPDIR` set as above (Windows, Python 3.12+).
- `python qa/test_chat.py`, `python qa/test_switch_host.py` and `python qa/isolated_switch.py` in a Hermes SDK environment. The last test uses a disposable pool with synthetic labels and no tokens.

## Boundaries

The focused connection/profile must resolve to exactly one matching route. Uses `cli.exec` with argv for `usage --provider openai-codex --json`, `auth list openai-codex` and, only on selection, `auth priority openai-codex <id> 0`. Checks pool order before and after the change. Checks the Desktop busy map, not remote jobs. No token reads, telemetry, or local credential files. Labels may be sensitive; do not post real screenshots or raw CLI output. Unsupported CLI layouts, numeric-only target IDs or ambiguous entries block switching. Read/check/write is not atomic.

## Privacy and permissions

Hermes may contact OpenAI during usage checks. The plugin has no independent network client, telemetry, self-updater or background service. The gateway uses the public SDK for `/qsquota`. For `/qsswitch` it checks for the profile’s `config.yaml` and invokes the trusted Hermes CLI directly (no shell) for `config path`, `auth list` and, only on explicit confirmation, `auth priority`. Labels can appear in chat history. Use a private installation and avoid concurrent priority edits. Removing the plugin does not revert saved priority. Desktop notification delivery, real-account switching and phone clients are not covered by the automated tests.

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
