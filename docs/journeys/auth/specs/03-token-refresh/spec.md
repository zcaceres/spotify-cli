# Slice 03: Proactive & Reactive Token Refresh

Part of the [Auth plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [slice 02](../02-no-browser-login/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) AU-6, AU-7, AU-8.

## Goal

Wire authenticated Spotify API request execution with session guards (`NOT_LOGGED_IN`, `TOKEN_CORRUPTED`), proactive
token refresh within 60 seconds of expiry, and reactive single refresh-and-retry on HTTP `401` — persisting the updated
`Auth Session` atomically once (`0o600`, eliminating legacy double `saveTokens`) while preserving `refreshToken` and
`scope` whenever Spotify omits them on refresh.

**Done when:** the tests below pass, and `scenarios/auth/03-token-refresh.txt` replays cleanly
(`bun run harness run scenarios/auth/03-token-refresh.txt`).

## Scope

**In:**
- `src/auth/nouns.ts`: add `"NOT_LOGGED_IN" | "TOKEN_EXPIRED" | "TOKEN_CORRUPTED"` to `AuthErrorCode` and add
  `RefreshRequest`.
- `src/auth/queries.ts`: reuses derived query `authStatus(read, now)` (`status === "expired"`) for the 60-second proactive refresh buffer (D11).
- `src/auth/verbs.ts`: pure verbs `requireSession(read)` and `completeRefresh(rawResponse, prior, now)`.
- `src/auth/ports.ts`: `RefreshAccessToken` (HTTP request port lives in `src/http/ports.ts` as `SendHttpRequest`).
- In-memory mocks:
  - `src/integrations/local-store/mock.ts`: track `writeCount()` (`store writes`).
  - `src/integrations/spotify-accounts/mock.ts`: `refreshAccessToken`, `omitNextRefreshField("refresh_token" | "scope")`, `failNextRefreshHttp(status)`, `failNextRefreshNetwork()`.
  - `src/integrations/spotify-api/mock.ts`: `SpotifyApiMock` (`request`, `queueStatus`).
- Harness commands: domain `api-request <path>` and world `store writes`, `oauth refresh-omit <refresh_token|scope>`,
  `oauth refresh-fail <status>`, `spotify next-status <status>`.

**Out:**
- HTTP `429` retry policy, 15s request timeout, and `403`/`404`/`5xx`/`204` status mapping (Slice 04).
- Real CLI wiring (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **Auth Session**, **Client Config**, **Auth Status**, **refresh session** (D22), **send API request** (D23)

## What it reads and writes

Reuses `ClientId`, `ClientConfig`, `AuthSession`, `StoredSessionRead`, and `AuthError` from Slice 01.

| Payload | Shape |
|---|---|
| `RefreshRequest` | `{ readonly refreshToken: string; readonly clientId: ClientId }` |

## Verbs (`src/auth/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `requireSession(read)` | Requires a present `AuthSession` before any authenticated API request (AU-6, D11, I6). | `NOT_LOGGED_IN`: `Not logged in. Run \`spotify auth login\` first.` / `TOKEN_CORRUPTED`: `Corrupted tokens file. Run \`spotify auth login\` to re-authenticate.` |
| `completeRefresh(rawResponse, prior, now)` | Parses Spotify token refresh response (`access_token`, `expires_in`, optional `refresh_token`, optional `scope`) via Zod; preserves `prior.refreshToken` if `refresh_token` is omitted and `prior.scope` if `scope` is omitted or empty; computes `expiresAt = now.getTime() + expires_in * 1000` (D5, D11, I6, I9). | `TOKEN_EXPIRED`: `Invalid token refresh response from Spotify` |

## Queries (`src/auth/queries.ts`)

The derived nouns this slice computes. Never stored, never refused.

| Function | Definition |
|---|---|
| `authStatus(read, now)` | Reused from Slice 01; returns `status: "expired"` when `now.getTime() >= session.expiresAt - 60_000`, otherwise `status: "valid"` (D11). |

## Harness

| Command | Kind | What it does |
|---|---|---|
| `api-request <path>` | domain | Loads session (`requireSession`), runs proactive refresh if `authStatus({ kind: "present", session }, now).status === "expired"` (writing session once), sends authenticated request; independently on HTTP `401`, refreshes once reactively (writing session once, up to 2 refreshes total per D21) and retries once; fails with `TOKEN_EXPIRED` if refresh fails or retry still returns `401`. Prints `<status> <json>`. |
| `store writes` | world | Prints `session_writes=<count>` showing how many atomic writes to `tokens.json` occurred. |
| `oauth refresh-omit <refresh_token\|scope>` | world | Makes the next Spotify Accounts refresh response omit `refresh_token` or `scope`. |
| `oauth refresh-fail <status>` | world | Makes the next Spotify Accounts token refresh return HTTP `<status>`. |
| `spotify next-status <status>` | world | Queues an HTTP status code for the next `api-request` call (default `200`). |

## Placeholders

*(None — all token refresh rules are decided: D11, D15, D21.)*

## Tests

- **Domain unit tests** (`src/auth/auth.test.ts`): pure given/when/then tests for `requireSession` (`missing`, `corrupted`, `present`), `authStatus` (boundary at `expiresAt - 61_000`, `expiresAt - 60_001`, `expiresAt - 60_000`, and past `expiresAt`), and `completeRefresh` (full payload, omitted `refresh_token`, omitted/empty `scope`, malformed payload).
- **Scenario:** `scenarios/auth/03-token-refresh.txt`.
