# Quota Switch · 1.0.0

**Standard Hermes 1.1.2 reports limits for one unidentified login.** This is not a total or necessarily the starred login’s quota. Per-login limits require a compatible `--all-logins` build.

Check Codex limits and choose a preferred login from the Hermes Desktop status bar.

Quota Switch puts Codex usage windows and login priority in a single Hermes Desktop popover. Check remaining limits and local reset times, set a low-quota warning, and give accounts local nicknames. Choosing a preferred login changes the focused profile’s Codex priority order, not necessarily the login serving an active chat. On standard Hermes 1.1.0, usage appears separately because the login is not identified. Individual limits require a compatible --all-logins build. The plugin uses Hermes CLI requests, not raw tokens; Hermes may contact OpenAI and renew a login for a standard usage check. No telemetry or automatic switching. Auto uses Korean for Korean locales and English everywhere else. Choose English or Korean in Settings to override it.

The optional `/qsquota` chat command reports Codex limits without selecting or identifying a login. Requires an enabled gateway plugin and a client that forwards plugin commands. Mobile compatibility is unverified.

Desktop notifications are off by default. Enable them in Settings and allow plugin notifications in Hermes and your OS. While the Desktop plugin is running, it can request one silent notification per low-quota episode per connection and profile. The message excludes account names and percentages. A fresh above-threshold reading rearms it. Delivery depends on away status and OS permissions; there is no phone push or background service.

Choose **Set preferred** to move a login to priority 0. Quota Switch re-reads the order and names the verified login using its local display name. This does not identify or replace the login serving the current session. If verification fails, refresh and check the order before retrying.

In a trusted, single-user private chat, `/qsswitch` lists saved Codex labels and numbers (not Desktop aliases). Labels may be stored in chat history. Use `/qsswitch N`, check the name and copy the full returned `/qsswitch N confirm CODE` line within 90 seconds in that same chat. Only the latest request is valid. A bare confirmation is rejected. Never forward the code. Numbers follow label order, not priority. This changes the gateway profile's saved priority via the Hermes CLI; it does not move an active turn. The gateway cannot see the Desktop busy indicator: wait for idle before confirming. Do not use on shared gateways. An ambiguous list or unverified profile blocks the change. Check the list again after any error. Requires the full plugin and trusted Hermes CLI on the gateway.

When Desktop reports a busy session, each eligible account shows Busy in red instead of Set preferred. The status bar stays unchanged. Buttons return when idle. You can still refresh limits. This is not a lock on remote jobs.

Under **Settings → Test notification**, switch to another app within five seconds, or choose **Cancel test**. The test requests one silent notification through Hermes without enabling alerts or resetting low-quota warnings. “Test requested” is not proof of delivery. Check Hermes → Settings → Notifications → Plugin notifications and your OS permissions. Hermes can suppress or throttle notifications.

## Marketplace artwork · sample data only

[Icon](assets/icon.svg) · [Limits](assets/limits.png) · [Busy](assets/busy.png) · [Verified priority](assets/priority.png) · [Settings](assets/settings.png)

These English previews use the renderer in a simulated Desktop host, not a live account.
