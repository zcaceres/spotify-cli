# Runbook: Auth

How a person, or an agent, walks the journey by hand: what needs eyes, a browser, a real sandbox or a judgment
call. Everything that can be scripted is a scenario, listed below; the [acceptance criteria](acceptance-criteria.md)
each step shows are in brackets.

## Before you start

```bash
bun install
bun run harness        # interactive; type help
```

Every external system is mocked in memory and starts from its fixtures; `reset` starts again.

## Scenarios

| Scenario | Shows |
|---|---|
| `scenarios/auth/01-pkce-login.txt` | Local-callback PKCE login, Client ID precedence, callback/exchange failures, `auth status` states, idempotent `auth logout`, and JSON/`--text` parity [AU-1, AU-2, AU-3, AU-5, AU-11] |
| `scenarios/auth/02-no-browser-login.txt` | Headless `--no-browser` login via pasted redirect URL on `stdin` with CSRF validation, zero browser/server side effects, and error rejection [AU-4] |
| `scenarios/auth/03-token-refresh.txt` | Unauthenticated/corrupted refusals, proactive 60s refresh preserving omitted fields, reactive single 401 retry, and single atomic write [AU-6, AU-7, AU-8] |
| `scenarios/auth/04-http-resilience.txt` | HTTP `429` 1s floor / 60s cap / no post-final sleep, 15s timeout, fail-fast `5xx`/network, and `403`/`404`/`204` status mapping [AU-9, AU-10] |

```bash
bun run harness run scenarios/auth
```

## By hand

### 1. Real Spotify PKCE login & filesystem permissions

1. Run `spotify auth login --client-id <your-client-id>` in a terminal with a browser available.
   - Browser opens Spotify's consent screen requesting all 16 scopes (including `user-read-playback-position`) and redirects to `http://127.0.0.1:8888/callback`. [AU-1]
   - `stderr` immediately prints the authorize URL notice before approval. [AU-1]
   - On macOS/Linux, `stat -f '%Lp' ~/.spotify-cli/tokens.json` (or `stat -c '%a'`) is `600` and `~/.spotify-cli` is `700`. [AU-1]
2. Run `spotify auth login --client-id <your-client-id>` on Windows (`dist/spotify-windows-x64.exe`).
   - System default browser opens via `cmd /c start` without ENOENT. [AU-1, AU-3]

### 2. Real `--no-browser` headless/SSH flow

1. Run `spotify auth login --no-browser --client-id <your-client-id>` in a shell without a display server.
   - Authorize URL prints to `stderr`; no browser launches and port `8888` is not bound. [AU-4]
   - Approving in another browser and pasting the full `http://127.0.0.1:8888/callback?code=...&state=...` URL completes login and saves `tokens.json` (`0o600`). [AU-4]
