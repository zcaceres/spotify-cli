# Slice 04: HTTP Resilience & Error/Exit Contract

Part of the [Auth plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [slice 03](../03-token-refresh/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) AU-9, AU-10.

## Goal

Introduce the pure `src/http/` bounded context enforcing the HTTP resilience and status-mapping rules (D9, D13, D16,
I5): 15-second request timeout, `429`-only retries (up to 3 total attempts, 1-second `Retry-After` floor, 60-second cap
with immediate `RATE_LIMITED` failure above 60s, and no sleep after the final failed attempt), clean `rate_limited`
operational notices without an `Error:` prefix, fail-fast `5xx`/network handling, and deterministic `403`/`404`/`204`
classification.

**Done when:** the tests below pass, and `scenarios/auth/04-http-resilience.txt` replays cleanly
(`bun run harness run scenarios/auth/04-http-resilience.txt`).

## Scope

**In:**
- `src/http/` bounded context (`nouns.ts`, `verbs.ts`, `ports.ts`, `format.ts`, `http.test.ts`).
- `src/integrations/spotify-api/mock.ts`: support `Retry-After` on queued statuses, queued timeouts, queued network
  errors, `204` empty responses, and a request `callCount()`.
- Harness commands: update `api-request` in `cli/commands/auth.ts` to use `planRateLimitRetry` (advancing the harness
  Clock on retry sleeps and emitting `notice: rate_limited retry_after_ms=<ms>`) and `classifyResponse`; update
  `cli/commands/spotify.ts` with `spotify next-status <status> [retry-after]`, `spotify next-timeout`,
  `spotify next-network-error`, and `spotify calls`.

**Out:**
- Real filesystem, OS browser, real `Bun.serve` callback, real `fetch` 15s `AbortSignal.timeout`, and `src/cli.ts`
  entrypoint wiring (Slice `05-cli-wiring`).

## Vocabulary

The Terminology this slice uses.

- **Auth Session**, **Clock**, **Retry Plan**, **HTTP Response Outcome**, **send API request**, **plan rate limit retry**, **classify response** (D23)

## What it reads and writes

| Payload | Shape |
|---|---|
| `HttpErrorCode` | `"API_ERROR" \| "RATE_LIMITED" \| "NOT_FOUND" \| "FORBIDDEN" \| "NETWORK_ERROR"` |
| `HttpExitCode` | `3 \| 4` |
| `HttpError` | `{ readonly exitCode: HttpExitCode; readonly code: HttpErrorCode; readonly message: string }` |
| `RetryPlan` | `{ readonly kind: "retry"; readonly waitMs: number } \| { readonly kind: "fail"; readonly error: HttpError }` |
| `HttpResponseOutcome` | `{ readonly kind: "empty" } \| { readonly kind: "json"; readonly body: unknown }` |

Constants in `src/http/nouns.ts`:
- `HTTP_TIMEOUT_MS = 15_000` (D9, I5)
- `MAX_429_ATTEMPTS = 3` (D16)
- `RETRY_AFTER_FLOOR_MS = 1_000` (D16)
- `RETRY_AFTER_CAP_MS = 60_000` (D16)

## Verbs (`src/http/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `planRateLimitRetry(attempt, retryAfterHeader)` | On HTTP `429` at 1-based `attempt`: fails without sleeping if `attempt >= 3` or parsed `Retry-After` exceeds 60s; floors `Retry-After: 0` to 1000ms; falls back to `1000 * attempt` ms when header is absent/unparseable (D9, D16, I5). | `RATE_LIMITED`: `Rate limited after max retries` / `Rate limited: Retry-After <N>s exceeds 60s cap` |
| `classifyResponse(status, body, contentType, path)` | Maps `204` and non-JSON `2xx` to `{ kind: "empty" }`, JSON `2xx` to `{ kind: "json", body }`, `403` to `FORBIDDEN`, `404` to `NOT_FOUND`, `429` to `RATE_LIMITED`, and other `4xx`/`5xx` to `API_ERROR` (D9, D13, D16). | `FORBIDDEN`: `Spotify API error 403: <path>` / `NOT_FOUND`: `Spotify API error 404: <path>` / `RATE_LIMITED`: `Rate limited after max retries` / `API_ERROR`: `Spotify API error <status>: <path>` |

## Queries (`src/http/queries.ts`)

No derived queries in `src/http/`.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `api-request <path>` | domain | Executes authenticated request with proactive/reactive refresh, `429`-only retry loop (emitting `notice: rate_limited retry_after_ms=<ms>` and advancing the Clock by `waitMs`), and `classifyResponse`. Prints `204 empty` on empty responses or `<status> <json>`. |
| `spotify next-status <status> [retry-after]` | world | Queues an HTTP status code (and optional `Retry-After` header value) for the next API call. |
| `spotify next-timeout` | world | Makes the next API call fail with a 15-second timeout (`[4/NETWORK_ERROR] Request timed out after 15000ms`). |
| `spotify next-network-error` | world | Makes the next API call fail with a network error (`[4/NETWORK_ERROR] Network error: ECONNRESET`). |
| `spotify calls` | world | Prints `api_calls=<count>` showing total requests sent to the Spotify Web API mock. |

## Placeholders

*(None — all HTTP resilience rules are decided: D9, D13, D16.)*

## Tests

- **Domain unit tests** (`src/http/http.test.ts`): pure given/when/then tests for `planRateLimitRetry` (attempt 1 with `Retry-After: 0` → 1000ms floor, `Retry-After: 5` → 5000ms, `Retry-After: 60` → 60000ms, `Retry-After: 61` → fail fast, missing/non-numeric header → fallback backoff `1000 * attempt`, attempt 3 → fail without sleeping) and `classifyResponse` (`200` JSON, `200` non-JSON, `204`, `403`, `404`, `429`, `500`).
- **Scenario:** `scenarios/auth/04-http-resilience.txt`.
