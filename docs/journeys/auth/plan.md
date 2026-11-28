# Auth: Plan

How the journey is built, slice by slice. What it must do is in its [acceptance criteria](acceptance-criteria.md);
decisions (D#) and questions (U#) are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md).

## Sources

The designs, flows, tickets and documents behind this journey, from its design session.

- [REQUIREMENTS.md](../../../REQUIREMENTS.md): D1, D5, D9, D11–D13, D15–D21, and I1, I5–I7, I9–I10.
- Legacy auth & HTTP implementation: `src/auth/flow.ts`, `src/auth/token-store.ts`, `src/auth/server.ts`, `src/auth/pkce.ts`, `src/commands/auth.ts`, `src/api/client.ts`, `src/errors.ts`, `src/config.ts`.
- [Spotify Web API OAuth 2.0 PKCE docs](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow): authorization code with PKCE, token refresh, scopes, and `429` rate limiting.

## Shape

A Human Listener or Agent / Script resolves a Spotify Developer Client ID (`--client-id` → `SPOTIFY_CLIENT_ID` →
stored Client Config), completes OAuth 2.0 PKCE via either the local callback server (`127.0.0.1:8888/callback`) or
`--no-browser` manual redirect URL paste, and exchanges the authorization code at Spotify Accounts for an Auth Session
stored atomically with `0o600` permissions. The actor can inspect Auth Status at any time (`auth status`, always
exiting `0`), make authenticated Spotify Web API requests that automatically refresh expiring or `401`-rejected tokens
under strict timeout and `429`-only retry rules, and log out idempotently (`auth logout`) while preserving Client
Config.

## Contexts, verbs and queries

Where this journey lives in the code. Each noun is a type in the context's `nouns.ts`. Each verb is a function in its
`verbs.ts`, and each derived noun a function in its `queries.ts`, each with a harness command of the same name.

| Context | Nouns | Verbs | Queries | Harness commands |
|---|---|---|---|---|
| `src/auth/` | `ClientId`, `AuthSession`, `ClientConfig`, `AuthStatus`, `PkceChallenge`, `OAuthCallback`, `RefreshRequest`, `AuthError` | `resolveClientId`, `startLogin`, `parseCallbackUrl`, `validateCallback`, `completeLogin`, `requireSession`, `completeRefresh`, `logout` | `authStatus`, `needsProactiveRefresh` | `auth-login`, `auth-status`, `auth-logout`, `api-request` |
| `src/http/` | `HttpError`, `RetryPlan`, `HttpResponseOutcome` | `planRateLimitRetry`, `classifyResponse` | — | `api-request` |

## External systems

Every system outside ours is mocked in `src/integrations/<system>/`; world commands make it do what the journey needs.

| System | What we need from it | World commands |
|---|---|---|
| `clock` | Current time in ms for token expiry and timeouts | `clock`, `clock advance <duration>`, `clock set <time>` |
| `local-store` | Atomic `0o600` read/write/delete of `tokens.json` and `config.json`, plus `SPOTIFY_CLIENT_ID` env | `store env-client-id <id\|clear>`, `store corrupt-tokens`, `store inspect`, `store writes` |
| `callback-server` | Local `127.0.0.1:8888/callback` listener, stray request filtering, port conflict, 120s timeout | `oauth callback <code> <state>`, `oauth callback-error <err>`, `oauth callback-stray`, `oauth callback-timeout`, `oauth port-in-use`, `oauth inspect` |
| `browser` | OS browser opener (`open` / `cmd /c start` / `xdg-open`) | `browser fail-next`, `browser inspect` |
| `terminal` | `stdin` line input for headless `--no-browser` redirect URL paste | `terminal paste <line...>` |
| `spotify-accounts` | OAuth code exchange and token refresh (`POST /api/token`) | `oauth exchange-fail <status>`, `oauth exchange-network-fail`, `oauth refresh-omit <refresh_token\|scope>`, `oauth refresh-fail <status>` |
| `spotify-api` | Authenticated HTTP calls, `401`, `429` + `Retry-After`, `403`/`404`/`5xx`/`204`, timeouts | `spotify next-status <status> [retry-after]`, `spotify next-timeout`, `spotify next-network-error`, `spotify calls` |

## Slices

Each slice is one capability, wired through every part of the system (harness commands, verbs, ports, mocks) with
a scenario that runs it. The first is the **tracer bullet**: the narrowest path a user would recognize, and nothing
else. Each later slice adds one capability, chosen from the criteria not yet met or from what running the journey
turned up. Each has a [spec](specs/) and a scenario in `scenarios/auth/`.

### Done

1. **01: PKCE login, status & logout.** Tracer bullet: local-callback PKCE `auth login` (Client ID resolution, 16 scopes, atomic `0o600` persistence, callback/exchange failure handling), `auth status` (`not_logged_in`, `valid`, `expired`, `corrupted`), and idempotent `auth logout` with JSON & `--text` parity. Covers AU-1, AU-2, AU-3, AU-5, AU-11.
   ([spec](specs/01-pkce-login/spec.md), `scenarios/auth/01-pkce-login.txt`)
2. **02: Headless `--no-browser` login.** Skips OS browser and local callback server, reads pasted full redirect URL from `stdin`, and validates CSRF `state` and `code`. Covers AU-4.
   ([spec](specs/02-no-browser-login/spec.md), `scenarios/auth/02-no-browser-login.txt`)
3. **03: Proactive & reactive token refresh.** Refreshes within 60s of expiry and reactively once on HTTP `401`, preserving `refresh_token`/`scope` on omission and writing atomically once. Covers AU-6, AU-7, AU-8.
   ([spec](specs/03-token-refresh/spec.md), `scenarios/auth/03-token-refresh.txt`)
4. **04: HTTP resilience & error/exit contract.** Enforces 15s timeout, `429`-only retries (3 attempts, 1s floor, 60s cap, no post-final sleep), clean `stderr` notices, and full status → `ErrorCode`/`ExitCode` mapping. Covers AU-9, AU-10.
   ([spec](specs/04-http-resilience/spec.md), `scenarios/auth/04-http-resilience.txt`)
5. **05: Real CLI & OS integration wiring.** Wires the real `spotify` binary (`src/cli.ts`, `src/commands/auth.ts`, `src/api/client.ts`, `src/errors.ts`, `src/output.ts`) onto `src/auth/` and `src/http/` with real atomic `0o600` disk adapters, Windows `cmd /c start`, `AbortSignal.timeout(15_000)`, `OAUTH_FAILED`, and clean `stderr` notices. Covers AU-1..AU-11 in production CLI.
   ([spec](specs/05-cli-wiring/spec.md))

### Next

*(All Auth slices are complete. Run the manual smoke tests in [runbook.md](runbook.md) against a real Spotify Developer app.)*

## Deferred

- Multi-account profile switching (Not Yet in Scope in `REQUIREMENTS.md`).
