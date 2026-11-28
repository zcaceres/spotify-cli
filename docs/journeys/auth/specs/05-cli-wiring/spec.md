# Slice 05: Real CLI & OS Integration Wiring

Part of the [Auth plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [slice 04](../04-http-resilience/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) AU-1 through AU-11 in the real `spotify` CLI binary.

## Goal

Wire the production `spotify` CLI entrypoint (`src/cli.ts`), auth command handlers (`src/commands/auth.ts`), and HTTP
client (`src/api/client.ts`) onto the verified `src/auth/` and `src/http/` domain cores via real OS, filesystem,
browser, callback-server, and `fetch` adapters — bringing the production binary into full parity with D1, D4, D6, D9,
D11–D21, and I1, I5–I7, I9–I10.

**Done when:** all unit, adapter, and CLI E2E tests pass (`bun run lint`, `bun run typecheck`, `bun test`,
`bun run harness run scenarios`), and the [runbook](../../runbook.md) by-hand checklist is ready for manual smoke
verification.

## Scope

**In:**
- Real integration adapters:
  - `src/integrations/local-store/real.ts`: atomic `0o600` temp-file write + rename inside `0o700` dir (injectable
    `configDir` for isolated tests, I10); Zod parsing for `tokens.json` (accepting both legacy space-separated `scope`
    string and `string[]`) and `config.json`.
  - `src/integrations/browser/real.ts`: OS browser opener (`open` on macOS, `cmd /c start "" <url>` on Windows,
    `xdg-open` on Linux) returning `Result<void, string>` without throwing (D11, D18).
  - `src/integrations/callback-server/real.ts`: real `127.0.0.1:8888/callback` server catching `EADDRINUSE` as
    `OAUTH_FAILED` suggesting `--no-browser`, ignoring non-`/callback` (404) and stray `/callback` requests missing
    `code`/`state`/`error`, with 120s timeout and injectable `serve`/`port`/`timeoutMs` for tests (D11, D18, D19).
  - `src/integrations/spotify-accounts/real.ts`: real PKCE generator (`src/auth/pkce.ts`) and `fetch`-based token
    exchange/refresh with `AbortSignal.timeout(15_000)` (D9, D11, I5).
  - `src/integrations/terminal/real.ts`: `stdin` single-line reader for `--no-browser` (D11, D18).
- Production CLI & HTTP wiring:
  - `src/errors.ts`: add `ErrorCode.OAUTH_FAILED` (D19).
  - `src/output.ts`: add `logNotice(event, details)` emitting clean notices to `stderr` without an `Error:` prefix in
    `--text` mode (D9).
  - `src/config.ts`: import `VERSION` from `package.json` (D14) and derive `SCOPES` from `REQUIRED_SCOPES` (D19).
  - `src/cli.ts`: honor `--text=true`/`--text=false` and reject invalid values with `INVALID_ARGUMENT`, register known
    boolean flags (`--no-browser`, `--public`, `--private`, `--collaborative`, `--no-collaborative`, `--play`,
    `--help`) so they never swallow following positional args, and support `-h` on subcommands (D13, I7).
  - `src/commands/index.ts`, `src/commands/auth.ts`, `src/formatters.ts`: expose canonical `auth login`, `auth status`,
    `auth logout` (D4, D6) backed by `src/auth/` verbs/queries/formatters with full JSON & `--text` parity (D1, D12,
    D17, D20, I1, I6, I9).
  - `src/api/client.ts`: delegate session checks, proactive/reactive refresh (D11, D15, D21), 15s timeout, `429`-only
    retry (D9, D16, I5), clean `logNotice`, and response classification to `src/auth/` and `src/http/`.

**Out:**
- Playback, catalog, playlist, library, and cache journeys (separate journeys in `docs/journeys/`).
- Batch chunking (`40` URIs for `/me/library`, `100` URIs for `/playlists/{id}/items`) — owned by the `playlists` and
  `catalog-library` journeys.

## Vocabulary

Uses all Auth and HTTP resilience Terminology from `REQUIREMENTS.md` (`Auth Session`, `Auth Status`, `Client Config`,
`Retry Plan`, `HTTP Response Outcome`, `login`, `logout`, `check auth status`, `refresh session`, `send API request`,
`plan rate limit retry`, `classify response`; D22, D23).

## What it reads and writes

| Target | Mode / Format |
|---|---|
| `~/.spotify-cli/` | Directory created with `0o700` |
| `~/.spotify-cli/tokens.json` | Atomic temp-file write + rename, `0o600` (`{ access_token, refresh_token, expires_at, scope }`) |
| `~/.spotify-cli/config.json` | Atomic temp-file write + rename, `0o600` (`{ client_id }`), written only after token exchange succeeds (D20) |

## Verbs & Queries

Reuses all verified domain functions from `src/auth/` (`resolveClientId`, `startLogin`, `parseCallbackUrl`,
`validateCallback`, `completeLogin`, `requireSession`, `completeRefresh`, `logout`, `authStatus`) and `src/http/`
(`planRateLimitRetry`, `classifyResponse`) without duplicating business rules.

## Harness

All 11 Auth criteria (`AU-1`–`AU-11`) are already covered by `scenarios/auth/01-pkce-login.txt` through
`scenarios/auth/04-http-resilience.txt`. No new harness commands are needed in this slice.

## Placeholders

*(None.)*

## Tests

- **Real adapter tests:**
  - `src/integrations/local-store/real.test.ts`: isolated temp-dir tests verifying `0o700`/`0o600` permissions, atomic
    write, corrupt JSON detection, legacy string `scope` upgrade, and `deleteSession` preserving `config.json`.
  - `src/integrations/callback-server/real.test.ts`: injectable-server tests verifying stray-callback survival,
    `EADDRINUSE` error suggesting `--no-browser`, CSRF mismatch, OAuth error, and timeout.
- **Updated CLI & client tests:**
  - `src/cli.test.ts`: `--text=false`/`--text=true`/`--text=bogus`, boolean flags before positional args, subcommand
    `-h`, `--version` matching `package.json`.
  - `src/commands/auth.test.ts`: canonical `auth login` (local & `--no-browser`), `auth status` (all 4 states, exit 0,
    `scope: string[]`), `auth logout` (idempotent).
  - `src/test/client.test.ts`: proactive refresh (single write), reactive 401 retry (independent per D21), 15s timeout,
    `429` 1s floor / 60s cap / no post-final sleep, `logNotice` without `Error:` prefix, and `403`/`404`/`500`/`204`.
- **Manual smoke:** [docs/journeys/auth/runbook.md](../../runbook.md) by-hand checklist.
