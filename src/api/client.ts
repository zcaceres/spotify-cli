/**
 * Low-level HTTP client for the Spotify Web API.
 *
 * Delegates session validation, proactive/reactive refresh (D11, D15, D21),
 * 15s request timeout, `429`-only bounded retries (D9, D16, I5), clean
 * `stderr` notices, and status classification to `src/auth/` and `src/http/`.
 *
 * @module
 */

import type { AuthError, AuthSession } from "../auth/nouns.ts";
import type {
  Now,
  ReadClientConfig,
  ReadEnvClientId,
  ReadSession,
  RefreshAccessToken,
  WriteSession,
} from "../auth/ports.ts";
import { authStatus } from "../auth/queries.ts";
import { completeRefresh, requireSession, resolveClientId } from "../auth/verbs.ts";
import { SPOTIFY_API_BASE } from "../config.js";
import { apiError, authError, ErrorCode, type ExitCode, networkError, SpotifyCliError } from "../errors.js";
import { HTTP_TIMEOUT_MS, type HttpError } from "../http/nouns.ts";
import type { Sleep } from "../http/ports.ts";
import { classifyResponse, planRateLimitRetry } from "../http/verbs.ts";
import { createRealLocalStore } from "../integrations/local-store/real.ts";
import { createRealSpotifyAccounts } from "../integrations/spotify-accounts/real.ts";
import { logNotice } from "../output.js";
import { classifyPlaybackError } from "../playback/verbs.ts";

/** Options for a Spotify API request. */
export interface RequestOptions {
  /** HTTP method (defaults to `"GET"`). */
  method?: string;
  /** Query parameters appended to the URL. `undefined` values are skipped. */
  params?: Record<string, string | number | boolean | undefined>;
  /** Request body, serialized as JSON. */
  body?: unknown;
}

/** Dependencies injected into {@link createSpotifyFetch}. */
export type SpotifyFetchDeps = {
  /** Read persisted Auth Session. */
  readonly readSession: ReadSession;
  /** Write persisted Auth Session atomically (`0o600`). */
  readonly writeSession: WriteSession;
  /** Read persisted Client Config. */
  readonly readClientConfig: ReadClientConfig;
  /** Read `SPOTIFY_CLIENT_ID` from environment. */
  readonly readEnvClientId: ReadEnvClientId;
  /** Refresh expired access token at Spotify Accounts. */
  readonly refreshAccessToken: RefreshAccessToken;
  /** Clock port returning current `Date`. */
  readonly now: Now;
  /** Sleep port for `429` retry delays. */
  readonly sleep: Sleep;
  /** Notice emitter for `rate_limited` events on `stderr`. */
  readonly writeNotice: (event: string, details?: Record<string, unknown>) => void;
  /** HTTP fetch implementation (defaults to `globalThis.fetch`). */
  readonly fetchFn?: typeof fetch;
  /** Per-request timeout in milliseconds (defaults to {@link HTTP_TIMEOUT_MS}). */
  readonly timeoutMs?: number;
};

/** Function signature matching {@link spotifyFetch}, used for dependency injection in tests. */
export type FetchFn = <T = unknown>(path: string, options?: RequestOptions) => Promise<T>;

function authErrorToCli(error: AuthError): SpotifyCliError {
  const exitCode: ExitCode = error.exitCode;
  return new SpotifyCliError(error.message, exitCode, { code: error.code });
}

function httpErrorToCli(error: HttpError, status?: number, path?: string): SpotifyCliError {
  const exitCode: ExitCode = error.exitCode;
  return new SpotifyCliError(error.message, exitCode, {
    code: error.code,
    ...(status !== undefined ? { status } : {}),
    ...(path !== undefined ? { path } : {}),
  });
}

function buildUrl(path: string, params?: Record<string, string | number | boolean | undefined>): string {
  const url = new URL(path.startsWith("/") ? `${SPOTIFY_API_BASE}${path}` : path);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

/**
 * Create a {@link FetchFn} wired to injected auth, clock, sleep, notice, and fetch ports.
 *
 * @param deps - Port implementations.
 * @returns Configured {@link FetchFn}.
 */
export function createSpotifyFetch(deps: SpotifyFetchDeps): FetchFn {
  const timeoutMs = deps.timeoutMs ?? HTTP_TIMEOUT_MS;

  async function refreshAndPersist(session: AuthSession): Promise<AuthSession> {
    const savedConfig = await deps.readClientConfig();
    const envClientId = deps.readEnvClientId();
    const resolved = resolveClientId({
      ...(envClientId !== undefined ? { env: envClientId } : {}),
      ...(savedConfig !== undefined ? { config: savedConfig } : {}),
    });
    if (!resolved.ok) throw authErrorToCli(resolved.error);

    const rawRefresh = await deps.refreshAccessToken({
      refreshToken: session.refreshToken,
      clientId: resolved.value,
    });
    if (!rawRefresh.ok) throw authErrorToCli(rawRefresh.error);

    const completed = completeRefresh(rawRefresh.value, session, deps.now());
    if (!completed.ok) throw authErrorToCli(completed.error);

    // D15: persist updated Auth Session atomically once.
    await deps.writeSession(completed.value);
    return completed.value;
  }

  async function sendWith429Retry(url: string, init: RequestInit): Promise<Response> {
    const fetchFn = deps.fetchFn ?? globalThis.fetch;

    for (let attempt = 1; ; attempt++) {
      let response: Response;
      try {
        response = await fetchFn(url, {
          ...init,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw networkError(`Network error: ${message}`);
      }

      if (response.status !== 429) {
        return response;
      }

      const plan = planRateLimitRetry(attempt, response.headers.get("Retry-After") ?? undefined);
      if (plan.kind === "fail") {
        throw apiError(plan.error.message, { code: ErrorCode.RATE_LIMITED, status: 429 });
      }

      // D9 & D16: emit clean rate_limited notice without Error: prefix, then sleep.
      deps.writeNotice("rate_limited", { retry_after_ms: plan.waitMs });
      await deps.sleep(plan.waitMs);
    }
  }

  return async function spotifyFetchImpl<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    const sessionRead = await deps.readSession();
    const sessionResult = requireSession(sessionRead);
    if (!sessionResult.ok) throw authErrorToCli(sessionResult.error);

    let session = sessionResult.value;
    if (authStatus({ kind: "present", session }, deps.now()).status === "expired") {
      session = await refreshAndPersist(session);
    }

    const url = buildUrl(path, options.params);
    const method = options.method ?? "GET";

    const buildInit = (accessToken: string): RequestInit => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
      };
      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
      }
      const init: RequestInit = { method, headers };
      if (options.body !== undefined) {
        init.body = JSON.stringify(options.body);
      }
      return init;
    };

    let response = await sendWith429Retry(url, buildInit(session.accessToken));

    // AU-8, D11 & D21: reactive refresh and single retry on HTTP 401 (independent of proactive refresh).
    if (response.status === 401) {
      session = await refreshAndPersist(session);
      response = await sendWith429Retry(url, buildInit(session.accessToken));
      if (response.status === 401) {
        const body = await response.text().catch(() => "");
        throw authError(`Unauthorized (token may be expired): ${body}`, ErrorCode.TOKEN_EXPIRED);
      }
    }

    const contentType = response.headers.get("content-type") ?? undefined;
    const isJsonSuccess =
      response.status >= 200 &&
      response.status < 300 &&
      response.status !== 204 &&
      Boolean(contentType?.includes("application/json"));
    let parsedBody: unknown;
    if (isJsonSuccess) {
      try {
        parsedBody = await response.json();
      } catch (err) {
        if (err instanceof SyntaxError) {
          throw apiError(`Invalid JSON response from Spotify API: ${path}`, {
            status: response.status,
            path,
          });
        }
        if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
          throw networkError(`Request timed out after ${HTTP_TIMEOUT_MS}ms: ${path}`);
        }
        throw networkError(`Network error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const classified = classifyResponse(response.status, parsedBody, contentType, path);
    if (!classified.ok) {
      const bodyText = await response.text().catch(() => "");
      if (bodyText) {
        let errorJson: unknown;
        try {
          errorJson = JSON.parse(bodyText);
        } catch {
          errorJson = undefined;
        }
        if (errorJson !== undefined) {
          const playbackErr = classifyPlaybackError(response.status, errorJson, path);
          if (playbackErr.code === "NO_ACTIVE_DEVICE") {
            throw apiError(playbackErr.message, { code: ErrorCode.NO_ACTIVE_DEVICE, status: response.status, path });
          }
          if (playbackErr.code === "PREMIUM_REQUIRED") {
            throw apiError(playbackErr.message, { code: ErrorCode.PREMIUM_REQUIRED, status: response.status, path });
          }
        }
      }
      const error = bodyText
        ? { ...classified.error, message: `Spotify API error ${response.status}: ${bodyText}` }
        : classified.error;
      throw httpErrorToCli(error, response.status, path);
    }

    if (classified.value.kind === "empty") {
      return undefined as T;
    }

    return classified.value.body as T;
  };
}

const defaultStore = createRealLocalStore();
const defaultAccounts = createRealSpotifyAccounts();

/**
 * Makes an authenticated request to the Spotify Web API using the real local store,
 * Spotify Accounts client, and `globalThis.fetch`.
 *
 * @typeParam T - Expected shape of the JSON response body.
 * @param path - API path (e.g. `"/me/player"`) or full URL.
 * @param options - HTTP method, query params, and/or JSON body.
 * @returns The parsed JSON response, or `undefined` for 204 / non-JSON responses.
 * @throws `SpotifyCliError` on auth, API, or network errors.
 */
export const spotifyFetch: FetchFn = createSpotifyFetch({
  readSession: defaultStore.readSession,
  writeSession: defaultStore.writeSession,
  readClientConfig: defaultStore.readClientConfig,
  readEnvClientId: defaultStore.readEnvClientId,
  refreshAccessToken: defaultAccounts.refreshAccessToken,
  now: () => new Date(),
  sleep: (ms) => Bun.sleep(ms),
  writeNotice: logNotice,
});
