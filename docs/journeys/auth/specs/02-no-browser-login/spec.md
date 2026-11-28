# Slice 02: Headless `--no-browser` Login

Part of the [Auth plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [slice 01](../01-pkce-login/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) AU-4 (and reinforces D13, D18, D19, D20, I6, I7, I9).

## Goal

Add headless `--no-browser` PKCE login so users in SSH, container, or display-less environments can complete `auth login`
without launching an OS browser or binding `127.0.0.1:8888`, by pasting the full redirected callback URL on `stdin`
with full CSRF `state` validation and atomic `0o600` persistence only after token exchange succeeds.

**Done when:** the tests below pass, and `scenarios/auth/02-no-browser-login.txt` replays cleanly
(`bun run harness run scenarios/auth/02-no-browser-login.txt`).

## Scope

**In:**
- Pure verb `parseCallbackUrl(rawInput)` in `src/auth/verbs.ts`.
- Port `ReadCallbackUrl` in `src/auth/ports.ts`.
- In-memory mock `src/integrations/terminal/mock.ts` (`TerminalMock`) + `terminal paste` world command, plus
  `browser inspect` and `oauth inspect` world commands to assert zero browser launches and zero callback server binds.
- `--no-browser[=true|false]` flag support in `cli/commands/auth.ts`.

**Out:**
- Proactive 60s refresh and reactive `401` refresh-and-retry (Slice 03).
- HTTP `429` retry policy and 15s timeout (Slice 04).
- Real CLI entrypoint wiring (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **Auth Session**, **Client Config**, **login**

## What it reads and writes

Reuses `ClientId`, `ClientConfig`, `AuthSession`, `OAuthCallback`, `ValidatedCallback`, `LoginResult`, and `AuthError`
from Slice 01.

| Payload | Shape |
|---|---|
| `rawInput` | `string` (pasted redirect URL line read from `stdin`) |

## Verbs (`src/auth/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `parseCallbackUrl(rawInput)` | Trims pasted `stdin` input, parses as a full URL matching `http://127.0.0.1:8888/callback`, and extracts `code`, `state`, and `error` query parameters into `OAuthCallback` before passing to `validateCallback` (D11, D18, D19). | `OAUTH_FAILED`: `No callback URL provided on stdin` / `Invalid callback URL: paste the full redirected URL` / `Invalid callback URL: expected redirect URI http://127.0.0.1:8888/callback` |

## Queries (`src/auth/queries.ts`)

No new queries added in this slice.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `auth-login [--client-id <id>] [--no-browser[=true\|false]] [--text[=true\|false]]` | domain | When `--no-browser` is true, skips `callbackServer.start` and `browser.open`, reads pasted callback URL from `world.terminal.readLine()`, runs `parseCallbackUrl` → `validateCallback` → `exchangeAuthCode` → `completeLogin`, writes Client Config + Auth Session atomically (`0o600`) only on success (D20), and prints notice + formatted login output. |
| `terminal paste <line...>` | world | Queues a line of `stdin` input for the next `--no-browser` login. |
| `browser inspect` | world | Prints `opened=<count>` showing how many times the OS browser launcher was invoked. |
| `oauth inspect` | world | Prints `binds=<count>` showing how many times the local callback server was bound. |

## Placeholders

*(None.)*

## Tests

- **Domain unit tests** (`src/auth/auth.test.ts`): pure given/when/then tests for `parseCallbackUrl` (valid full redirect URL with `code` + `state`, URL with `error`, empty/whitespace input, bare authorization code, wrong host/path, surrounding whitespace).
- **Scenario:** `scenarios/auth/02-no-browser-login.txt`.
