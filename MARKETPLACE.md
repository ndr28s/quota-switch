# Quota Switch

Check Codex limits and choose a preferred login from the Hermes Desktop status bar.

Quota Switch puts Codex usage windows and login priority in a single Hermes Desktop popover. Check remaining limits and local reset times, set a low-quota warning, and give accounts local nicknames. Choosing a preferred login changes the focused profile’s Codex priority order, not necessarily the login serving an active chat. On standard Hermes 1.1.0, usage appears separately because the login is not identified. Individual limits require a compatible --all-logins build. The plugin uses Hermes CLI requests, not raw tokens; Hermes may contact OpenAI and renew a login for a standard usage check. No telemetry or automatic switching. Auto uses Korean for Korean locales and English everywhere else. Choose English or Korean in Settings to override it.

The optional `/qsquota` chat command reports Codex limits without selecting or identifying a login. Requires an enabled gateway plugin and a client that forwards plugin commands. Mobile compatibility is unverified.
