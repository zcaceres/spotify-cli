# Slice 01: PKCE Login, Status & Logout

Part of the [Auth plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md).

Covers [acceptance criteria](../../acceptance-criteria.md) AU-1, AU-2, AU-3, AU-5, AU-11.

## Goal

Wire the `auth` bounded context (`nouns.ts`, `queries.ts`, `verbs.ts`, `ports.ts`, `format.ts`) and in-memory mocks
(`local-store`, `callback-server`, `browser`, `spotify-accounts`) through the harness for the tracer bullet: local-callback
PKCE `auth login`, `auth status` across all four states (`not_logged_in`, `valid`, `expired`, `corrupted`), and
idempotent `auth logout` with full JSON and `--text` field parity.

**Done when:** the tests below pass, and `scenarios/auth/01-pkce-login.txt` replays cleanly
(`bun run harness run scenarios/auth/01-pkce-login.txt`).

## Scope

**In:**
- `src/auth/` bounded context (`nouns.ts`, `queries.ts`, `verbs.ts`, `ports.ts`, `format.ts`) with ports
  `ReadSession`, `WriteSession`, `DeleteSession`, `ReadClientConfig`, `WriteClientConfig`, `ReadEnvClientId`,
  `GeneratePkce`, `OpenBrowser`, `StartCallbackServer`, `ExchangeAuthCode`, and `Now`.
- In-memory integration mocks: `src/integrations/local-store/mock.ts`, `src/integrations/callback-server/mock.ts`,
  `src/integrations/browser/mock.ts`, `src/integrations/spotify-accounts/mock.ts`.
- Harness commands: domain (`auth-login`, `auth-status`, `auth-logout`) and world (`store`, `oauth`, `browser`).
- All 16 OAuth scopes (D19), atomic `0o600` store semantics persisting `Client Config` alongside `Auth Session` only
  after token exchange succeeds (D15, D20, I6), `OAUTH_FAILED` error code (D19), Client ID resolution precedence (D11),
  browser-failure fallback, stray-callback resilience, port-conflict error, `--text=true`/`--text=false` parsing (D13,
  I7), and JSON/`--text` parity (D1, D12, I1, I9).

**Out:**
- `--no-browser` stdin redirect URL paste (Slice 02).
- Proactive 60s refresh and reactive `401` refresh-and-retry (Slice 03).
- HTTP `429` retries and 15s timeout policy (Slice 04).
- Real `spotifyFetch` and `src/cli.ts` entrypoint wiring (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **Auth Session**, **Auth Status**, **Client Config**
- **login**, **logout**, **check auth status**

## What it reads and writes

| Payload | Shape |
|---|---|
| `ClientId` | `Nominal<string, "ClientId">` (non-empty trimmed string) |
| `ClientConfig` | `{ readonly clientId: ClientId }` |
| `AuthSession` | `{ readonly accessToken: string; readonly refreshToken: string; readonly expiresAt: number; readonly scope: readonly string[] }` |
| `StoredSessionRead` | `{ readonly kind: "missing" } \| { readonly kind: "corrupted"; readonly reason: string } \| { readonly kind: "present"; readonly session: AuthSession }` |
| `AuthStatus` | `{ readonly status: "not_logged_in" } \| { readonly status: "corrupted"; readonly error: "TOKEN_CORRUPTED" } \| { readonly status: "valid" \| "expired"; readonly expires_at: number; readonly scope: readonly string[] }` |
| `LoginResult` | `{ readonly status: "logged_in"; readonly expires_at: number; readonly scope: readonly string[] }` |
| `LogoutResult` | `{ readonly status: "logged_out" }` |
| `AuthError` | `{ readonly exitCode: 1 \| 2 \| 4; readonly code: "INVALID_ARGUMENT" \| "MISSING_CLIENT_ID" \| "OAUTH_FAILED" \| "NETWORK_ERROR"; readonly message: string }` |

## Verbs (`src/auth/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `resolveClientId(sources)` | Resolves Client ID in order: `--client-id` flag → `SPOTIFY_CLIENT_ID` env → `ClientConfig.clientId` (D11, D13, I7). | `INVALID_ARGUMENT`: `--client-id requires a value` (exit 1) / `MISSING_CLIENT_ID`: `No client ID found. Provide --client-id, set SPOTIFY_CLIENT_ID, or save to ~/.spotify-cli/config.json` (exit 2) |
| `startLogin(clientId, pkce, state)` | Builds Spotify authorize URL with `response_type=code`, `code_challenge_method=S256`, `redirect_uri=http://127.0.0.1:8888/callback`, and all 16 scopes (D11, D19). | *(pure builder; never refused once `ClientId` is resolved)* |
| `validateCallback(callback, expectedState)` | Rejects Spotify `error` param, missing `code`/`state`, or mismatched CSRF `state` (D11, D18, D19). | `OAUTH_FAILED`: `OAuth error: <error>` / `Missing code or state in callback` / `State mismatch — possible CSRF attack` |
| `completeLogin(rawResponse, now)` | Parses Spotify token response (`access_token`, `refresh_token`, `expires_in`, `scope`) into `AuthSession` with `expiresAt = now.getTime() + expires_in * 1000` and `scope` split into `string[]` (D5, D12, I9). | `OAUTH_FAILED`: `Invalid token response from Spotify` |
| `logout()` | Always returns `{ status: "logged_out" }` for idempotent session deletion while preserving Client Config (D17). | *(never refused)* |

## Queries (`src/auth/queries.ts`)

The derived nouns this slice computes. Never stored, never refused.

| Function | Definition |
|---|---|
| `authStatus(read, now)` | Maps `missing` → `not_logged_in`; `corrupted` → `{ status: "corrupted", error: "TOKEN_CORRUPTED" }`; `present` → `expired` if `now.getTime() >= session.expiresAt - 60_000` else `valid`, always including `expires_at` (Unix ms) and `scope` (`string[]`) (D11, D12, D17, I6, I9). |

## Harness

| Command | Kind | What it does |
|---|---|---|
| `auth-login [--client-id <id>] [--text[=true\|false]]` | domain | Resolves Client ID, starts local callback server (failing fast with `OAUTH_FAILED` if port 8888 is in use: `Callback port 8888 is already in use; retry with --no-browser`), opens browser (continuing if opener fails), validates callback, exchanges code, writes Client Config + Auth Session atomically (`0o600`) only after exchange succeeds (D20), prints `notice: waiting_for_login <url>` and JSON or `--text`. |
| `auth-status [--text[=true\|false]]` | domain | Reads stored Auth Session and Clock, computes `authStatus`, prints JSON or `--text` (always exit 0). |
| `auth-logout [--text[=true\|false]]` | domain | Deletes stored Auth Session (preserving Client Config), prints JSON or `--text` (always exit 0). |
| `store env-client-id <id\|clear>` | world | Sets or clears `SPOTIFY_CLIENT_ID` in the mock environment. |
| `store corrupt-tokens` | world | Writes corrupt JSON into the mock `tokens.json`. |
| `store inspect` | world | Prints current mock store state (`tokens=<present\|corrupted\|missing> mode=<0600\|none> config=<clientId\|missing> mode=<0600\|none>`). |
| `oauth callback <code> <state>` | world | Queues a callback delivery for the next `auth-login` (`<state>` may be `MATCH` to echo the generated CSRF state). |
| `oauth callback-error <error>` | world | Queues an OAuth `error` callback (e.g. `access_denied`). |
| `oauth callback-stray` | world | Queues a stray callback missing `code`/`state` ahead of the real callback. |
| `oauth callback-timeout` | world | Makes the next callback server wait time out after 120s (`OAuth callback timed out after 120 seconds`). |
| `oauth port-in-use` | world | Makes the next callback server bind fail with `EADDRINUSE`. |
| `oauth exchange-fail <status>` | world | Makes the next Spotify Accounts token exchange return HTTP `<status>`. |
| `oauth exchange-network-fail` | world | Makes the next Spotify Accounts token exchange fail with a network error. |
| `browser fail-next` | world | Makes the next OS browser launch fail. |

## Placeholders

*(None — all Auth rules for this slice are decided: D11, D15, D17–D20.)*

## Tests

- **Domain unit tests** (`src/auth/auth.test.ts`): pure given/when/then tests for `resolveClientId`, `startLogin` (16 scopes + S256 params), `validateCallback`, `completeLogin`, `authStatus` (boundary at `expiresAt - 60_000` and `expiresAt - 60_001`, corrupted, missing), `logout`, and JSON/`--text` format parity.
- **Scenario:** `scenarios/auth/01-pkce-login.txt`.
