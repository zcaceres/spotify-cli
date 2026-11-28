# Auth: Acceptance Criteria

A **Human Listener** or **Agent / Script** (using a Client ID registered by a **Spotify Developer App Owner**) starts
unauthenticated, establishes and inspects a local OAuth 2.0 PKCE **Auth Session**, executes resilient authenticated
Spotify API requests with automatic token refresh, and logs out cleanly. Built so far as the harness and CLI
([plan](plan.md)).

Rules that hold whichever journey is involved, and the decisions (D#), questions (U#) and invariants (I#) cited here,
are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md). These criteria say what Human Listeners and Agents / Scripts can
do and see; they cite rules rather than restate them. Each slice's [spec](specs/) names the criteria it covers.

Each criterion is one or more Gherkin scenarios tagged with its id (`@AU-1`) and the decisions, questions and
invariants it cites. Scenarios that share an id make up one criterion.

## Steps

1. **Authenticate (`auth login`).** The actor resolves a Client ID, completes PKCE via local callback or `--no-browser`, and persists an Auth Session and Client Config.
2. **Inspect Auth Status (`auth status`).** The actor inspects whether the stored Auth Session is valid, expired, corrupted, or missing.
3. **Execute Authenticated Requests & Refresh.** Authenticated API requests refresh expiring or `401`-rejected tokens and enforce HTTP timeout, `429` retry, and error/exit code contracts.
4. **Log Out (`auth logout`).** The actor deletes the stored Auth Session idempotently while preserving Client Config.

## 1. Authenticate (`auth login`)

```gherkin
@AU-1 @D1 @D11 @D12 @D15 @D18 @D19 @I1 @I6 @I9
Scenario: Happy-path local-callback PKCE login persists Auth Session and Client Config
  Given no Auth Session or Client Config is stored
  When the actor runs auth login with --client-id "my_client_id" and completes the local OAuth callback
  Then the authorize URL notice is emitted to stderr requesting all 16 scopes (D19)
  And the Auth Session and Client Config are saved atomically with 0o600 permissions (D11, D15, I6)
  And stdout reports status "logged_in", expires_at in Unix ms, and scope as a list of 16 scopes in JSON and --text (D1, D12, I1, I9)

@AU-1 @D11
Scenario: Client ID falls back to SPOTIFY_CLIENT_ID and saved Client Config
  Given Client Config holds "saved_client_id" and SPOTIFY_CLIENT_ID is unset
  When the actor runs auth login without --client-id and completes the local OAuth callback
  Then login succeeds using "saved_client_id"
  And when SPOTIFY_CLIENT_ID is set to "env_client_id", auth login prefers "env_client_id" over Client Config
```

```gherkin
@AU-2 @D11 @D13 @I7
Scenario: Missing Client ID fails with MISSING_CLIENT_ID
  Given no --client-id flag, no SPOTIFY_CLIENT_ID, and no saved Client Config
  When the actor runs auth login
  Then the command fails with ExitCode.AUTH (2) and ErrorCode.MISSING_CLIENT_ID

@AU-2 @D13 @I7
Scenario: Empty --client-id fails with INVALID_ARGUMENT
  Given --client-id is passed as an empty string
  When the actor runs auth login
  Then the command fails with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT
```

```gherkin
@AU-3 @D11 @D18 @D19
Scenario: Browser launch failure keeps the local callback server running
  Given the OS Browser Opener fails to launch
  When the actor runs auth login and completes the callback manually using the stderr authorize URL
  Then auth login still succeeds and persists the Auth Session (D18)

@AU-3 @D11 @D18
Scenario: Stray callback requests do not abort local-callback login
  Given the local callback server receives a stray request missing code and state before the real callback
  When the real callback with matching state arrives
  Then the stray request is ignored and auth login succeeds (D11)

@AU-3 @D18 @D19
Scenario: Port conflict on 127.0.0.1:8888 fails fast suggesting --no-browser
  Given port 8888 is already bound
  When the actor runs auth login
  Then the command fails immediately with ExitCode.AUTH (2), ErrorCode.OAUTH_FAILED, and a message suggesting --no-browser (D18, D19)

@AU-3 @D11 @D18 @D19 @D20 @I6
Scenario: OAuth callback error, CSRF state mismatch, timeout, or token-exchange HTTP error fails with OAUTH_FAILED
  Given the callback returns an OAuth error, a mismatched CSRF state, times out after 120s, or Spotify Accounts rejects the token exchange
  When the actor runs auth login
  Then the command fails with ExitCode.AUTH (2) and ErrorCode.OAUTH_FAILED (D19)
  And no Auth Session or Client Config is written or overwritten (D20, I6)

@AU-3 @D9 @D16 @D20 @I5 @I6
Scenario: Network or timeout failure during token exchange fails with NETWORK_ERROR
  Given Spotify Accounts is unreachable or exceeds the 15s request timeout
  When the actor runs auth login
  Then the command fails with ExitCode.NETWORK (4) and ErrorCode.NETWORK_ERROR
  And no Auth Session or Client Config is written or overwritten (D20, I6)
```

```gherkin
@AU-4 @D11 @D18 @D19 @I6 @I9
Scenario: Headless --no-browser login validates a pasted full redirect URL
  Given the actor runs auth login --no-browser with a valid Client ID
  When the actor pastes the full redirected callback URL containing matching state and code on stdin
  Then no browser is launched and no local callback server is bound (D11, D18)
  And the Auth Session is persisted atomically with 0o600 permissions and logged_in is emitted (D12, I6, I9)

@AU-4 @D18 @D19
Scenario: Headless --no-browser rejects invalid URLs, bare codes, OAuth errors, or state mismatches
  Given the actor runs auth login --no-browser
  When stdin supplies a malformed URL, a bare code without state, a callback with error, or a mismatched CSRF state
  Then the command fails with ExitCode.AUTH (2) and ErrorCode.OAUTH_FAILED (D18, D19)
```

## 2. Inspect Auth Status (`auth status`)

```gherkin
@AU-5 @D1 @D11 @D12 @D17 @I1 @I6 @I9
Scenario: auth status reports not_logged_in, valid, expired, and corrupted with exit code 0
  Given no Auth Session is stored
  When the actor runs auth status
  Then it exits 0 and reports status "not_logged_in" in both JSON and --text (D1, D17, I1)

@AU-5 @D1 @D11 @D12 @D17 @I1 @I9
Scenario: auth status transitions from valid to expired as the Clock advances within 60s of expires_at
  Given a valid Auth Session expires in 1 hour
  When the actor runs auth status immediately
  Then it exits 0 and reports status "valid", expires_at in Unix ms, and scope as a list in both JSON and --text (D1, D12, I1, I9)
  When the Clock advances to 60 seconds before expires_at
  And the actor runs auth status
  Then it exits 0 and reports status "expired" with expires_at and scope in both JSON and --text (D11, D17, I1, I9)

@AU-5 @D1 @D11 @D17 @I1 @I6
Scenario: auth status surfaces corrupted tokens distinctly instead of not_logged_in
  Given tokens.json contains corrupt JSON or missing required fields
  When the actor runs auth status
  Then it exits 0 and reports status "corrupted" with error "TOKEN_CORRUPTED" in both JSON and --text (D11, D17, I1, I6)
```

## 3. Execute Authenticated Requests & Refresh

```gherkin
@AU-6 @D11 @I6
Scenario: Authenticated request refuses missing or corrupted Auth Session
  Given no Auth Session exists or tokens.json is corrupted
  When an authenticated Spotify Web API request is attempted
  Then it fails with ExitCode.AUTH (2) and ErrorCode.NOT_LOGGED_IN or ErrorCode.TOKEN_CORRUPTED (D11, I6)
```

```gherkin
@AU-7 @D11 @D15 @I6
Scenario: Proactive token refresh runs within 60s of expiry and preserves omitted fields
  Given an Auth Session is within 60s of expires_at
  When an authenticated Spotify Web API request is executed
  And Spotify Accounts returns a new access_token while omitting refresh_token and scope
  Then the Auth Session is written atomically once with 0o600 permissions, preserving the prior refresh_token and scope (D11, D15, I6)
  And the request succeeds using the refreshed access_token
```

```gherkin
@AU-8 @D11 @D15 @D21 @I6
Scenario: Reactive refresh retries once on HTTP 401 (independently of proactive refresh)
  Given an Auth Session is used for an authenticated request (even if it was just proactively refreshed)
  When Spotify Web API returns HTTP 401 on the first attempt and 200 on the retry
  Then the CLI refreshes the Auth Session once reactively, persists it atomically, and retries the request once (D11, D15, D21)

@AU-8 @D11
Scenario: Reactive refresh failure or repeated 401 fails with TOKEN_EXPIRED
  Given an Auth Session is rejected with HTTP 401
  When the token refresh fails or the retried request still returns HTTP 401
  Then the command fails with ExitCode.AUTH (2) and ErrorCode.TOKEN_EXPIRED (D11)
```

```gherkin
@AU-9 @D9 @D16 @I5
Scenario: HTTP 429 retries up to 3 total attempts with 1s floor and clean stderr notice
  Given Spotify Web API returns HTTP 429 with Retry-After 0 on attempt 1 and HTTP 200 on attempt 2
  Then the CLI emits a rate_limited notice to stderr without an "Error:" prefix in --text mode, sleeps 1s (floor), and succeeds on attempt 2 (D9, D16, I5)

@AU-9 @D9 @D16 @I5
Scenario: HTTP 429 with Retry-After above 60s fails immediately without sleeping
  Given Spotify Web API returns HTTP 429 with Retry-After 120
  Then the CLI fails immediately without sleeping with ExitCode.API (3) and ErrorCode.RATE_LIMITED (D16, I5)

@AU-9 @D9 @D16 @I5
Scenario: Exhausted 429 retries fail without sleeping after the final attempt
  Given Spotify Web API returns HTTP 429 with Retry-After 2 on 3 consecutive attempts
  Then the CLI sleeps only after attempts 1 and 2, does not sleep after attempt 3, and fails with ExitCode.API (3) and ErrorCode.RATE_LIMITED (D9, D16, I5)
```

```gherkin
@AU-10 @D9 @D16 @I5
Scenario: Request timeout, network error, and 5xx fail fast without retry
  Given Spotify Web API times out after 15s or drops the connection
  Then the CLI fails immediately without retry with ExitCode.NETWORK (4) and ErrorCode.NETWORK_ERROR (D9, D16, I5)
  Given Spotify Web API returns HTTP 500
  Then the CLI fails immediately without retry with ExitCode.API (3) and ErrorCode.API_ERROR (D16)

@AU-10 @D13
Scenario: HTTP status codes map deterministically to ErrorCodes and empty responses
  Given Spotify Web API returns HTTP 403, 404, or 204
  Then 403 maps to ErrorCode.FORBIDDEN (exit 3), 404 maps to ErrorCode.NOT_FOUND (exit 3), and 204 returns an empty success result (D13)
```

## 4. Log Out (`auth logout`)

```gherkin
@AU-11 @D1 @D17 @I1
Scenario: auth logout deletes Auth Session, preserves Client Config, and is idempotent
  Given an Auth Session and Client Config are stored
  When the actor runs auth logout
  Then tokens.json is deleted, Client Config remains intact, and stdout reports status "logged_out" in JSON and --text (D1, D17, I1)
  When the actor runs auth logout again while already logged out
  Then it exits 0 and reports status "logged_out" (D17)
```
