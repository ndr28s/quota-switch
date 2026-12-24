# Per-login Codex quota — upstream request draft (not submitted)

Hermes Agent 1.1.0: `ModelFacts.account_usage(provider)` and `hermes usage --provider ... --json` have no login selector. The CLI JSON includes `fetched_at` and `windows[].resets_at` but no pool identity. `session.account_usage` follows a session, not an arbitrary pool row. `credentialed_provider_request` does not accept a pool entry selector. `ExternalLogins` is scoped to the registered external provider.

Please expose a read-only profile-scoped batch usage API for Codex, keyed by an opaque pool entry reference, with account vs model scope, window label, used percent, reset time, timestamp, and per-entry unavailable status. Keep authentication in Hermes. Do not rotate credentials or change priority to inspect another account. Require explicit authorization and restrict results to the focused route. Reject stale references. Test reversed priority, partial failure, missing windows and identical names.

Until supported: no token access, no private imports, no speculative attribution. Desktop-only renderer; test CLI RPC availability on an isolated profile before installation.
