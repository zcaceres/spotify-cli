import { z } from "zod";
import { err, ok, type Result } from "../shared/types.ts";
import {
  type AuthError,
  type AuthSession,
  type ClientConfig,
  ClientId,
  type LoginPlan,
  type LoginResult,
  type LogoutResult,
  OAUTH_REDIRECT_URI,
  type OAuthCallback,
  type PkceChallenge,
  REQUIRED_SCOPES,
  SPOTIFY_AUTHORIZE_URL,
  type StoredSessionRead,
  type ValidatedCallback,
} from "./nouns.ts";

/** Inputs consulted when resolving a Spotify Client ID in precedence order. */
export type ClientIdSources = {
  /** Value passed via `--client-id` flag (may be empty if explicitly blank). */
  readonly flag?: string;
  /** Value from `SPOTIFY_CLIENT_ID` environment variable. */
  readonly env?: string;
  /** Saved Client Config from `~/.spotify-cli/config.json`. */
  readonly config?: ClientConfig;
};

const TokenExchangeResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string(),
});

const TokenRefreshResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

/**
 * Resolve a Spotify {@link ClientId} in priority order: `--client-id` flag, `SPOTIFY_CLIENT_ID` env, then saved
 * {@link ClientConfig} (D11, D13, I7).
 *
 * @param sources - Candidate Client ID sources.
 * @returns Resolved {@link ClientId} or a typed {@link AuthError}.
 */
export function resolveClientId(sources: ClientIdSources): Result<ClientId, AuthError> {
  if (sources.flag !== undefined) {
    const trimmed = sources.flag.trim();
    if (trimmed === "") {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--client-id requires a value",
      });
    }
    return ok(ClientId(trimmed));
  }

  if (sources.env !== undefined && sources.env.trim() !== "") {
    return ok(ClientId(sources.env.trim()));
  }

  if (sources.config !== undefined) {
    return ok(sources.config.clientId);
  }

  return err({
    exitCode: 2,
    code: "MISSING_CLIENT_ID",
    message: "No client ID found. Provide --client-id, set SPOTIFY_CLIENT_ID, or save to ~/.spotify-cli/config.json",
  });
}

/**
 * Build a PKCE S256 {@link LoginPlan} requesting all 16 required scopes (D11, D19).
 *
 * @param clientId - Resolved Spotify app Client ID.
 * @param pkce - Generated PKCE code verifier and S256 challenge.
 * @param state - Generated CSRF state token.
 * @returns Constructed {@link LoginPlan} including the full authorize URL.
 */
export function startLogin(clientId: ClientId, pkce: PkceChallenge, state: string): LoginPlan {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: OAUTH_REDIRECT_URI,
    scope: REQUIRED_SCOPES.join(" "),
    code_challenge_method: "S256",
    code_challenge: pkce.challenge,
    state,
  });

  return {
    clientId,
    authorizeUrl: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`,
    state,
    codeVerifier: pkce.verifier,
  };
}

/**
 * Parse a pasted OAuth redirect URL from `stdin` (`--no-browser`) into an {@link OAuthCallback} (D11, D18, D19).
 *
 * @param rawInput - Raw line read from `stdin`.
 * @returns Parsed {@link OAuthCallback} or an `OAUTH_FAILED` {@link AuthError}.
 */
export function parseCallbackUrl(rawInput: string): Result<OAuthCallback, AuthError> {
  const trimmed = rawInput.trim();
  if (trimmed === "") {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: "No callback URL provided on stdin",
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: "Invalid callback URL: paste the full redirected URL",
    });
  }

  if (`${parsed.origin}${parsed.pathname}` !== OAUTH_REDIRECT_URI) {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: `Invalid callback URL: expected redirect URI ${OAUTH_REDIRECT_URI}`,
    });
  }

  const code = parsed.searchParams.get("code");
  const state = parsed.searchParams.get("state");
  const error = parsed.searchParams.get("error");
  return ok({
    ...(code !== null ? { code } : {}),
    ...(state !== null ? { state } : {}),
    ...(error !== null ? { error } : {}),
  });
}

/**
 * Validate an incoming {@link OAuthCallback} against the expected CSRF `state` (D11, D18, D19).
 *
 * @param callback - Raw callback query parameters.
 * @param expectedState - CSRF state sent in the authorize URL.
 * @returns Validated callback (`ValidatedCallback`) or an `OAUTH_FAILED` {@link AuthError}.
 */
export function validateCallback(callback: OAuthCallback, expectedState: string): Result<ValidatedCallback, AuthError> {
  if (callback.error !== undefined && callback.error !== "") {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: `OAuth error: ${callback.error}`,
    });
  }

  if (!callback.code || !callback.state) {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: "Missing code or state in callback",
    });
  }

  if (callback.state !== expectedState) {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: "State mismatch — possible CSRF attack",
    });
  }

  return ok({ code: callback.code, state: callback.state });
}

/**
 * Parse a Spotify Accounts token exchange payload into an {@link AuthSession} and {@link LoginResult} (D5, D12, I9).
 *
 * @param rawResponse - Unparsed JSON body returned by Spotify Accounts.
 * @param now - Current timestamp from the Clock port.
 * @returns Parsed session and CLI login output, or an `OAUTH_FAILED` {@link AuthError}.
 */
export function completeLogin(
  rawResponse: unknown,
  now: Date,
): Result<{ readonly session: AuthSession; readonly result: LoginResult }, AuthError> {
  const parsed = TokenExchangeResponseSchema.safeParse(rawResponse);
  if (!parsed.success) {
    return err({
      exitCode: 2,
      code: "OAUTH_FAILED",
      message: "Invalid token response from Spotify",
    });
  }

  const expiresAt = now.getTime() + parsed.data.expires_in * 1000;
  const scope = parsed.data.scope.split(/\s+/).filter((entry) => entry.length > 0);
  const session: AuthSession = {
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token,
    expiresAt,
    scope,
  };

  return ok({
    session,
    result: {
      status: "logged_in",
      expires_at: expiresAt,
      scope,
    },
  });
}

/**
 * Require a valid present {@link AuthSession} before executing an authenticated request (AU-6, D11, I6).
 *
 * @param read - Result of reading `tokens.json` from local storage.
 * @returns The active {@link AuthSession} or a `NOT_LOGGED_IN` / `TOKEN_CORRUPTED` {@link AuthError}.
 */
export function requireSession(read: StoredSessionRead): Result<AuthSession, AuthError> {
  switch (read.kind) {
    case "missing":
      return err({
        exitCode: 2,
        code: "NOT_LOGGED_IN",
        message: "Not logged in. Run `spotify auth login` first.",
      });
    case "corrupted":
      return err({
        exitCode: 2,
        code: "TOKEN_CORRUPTED",
        message: "Corrupted tokens file. Run `spotify auth login` to re-authenticate.",
      });
    case "present":
      return ok(read.session);
    default:
      return read satisfies never;
  }
}

/**
 * Parse a Spotify Accounts token refresh payload into an updated {@link AuthSession}, preserving `prior.refreshToken`
 * and `prior.scope` whenever Spotify omits them (D5, D11, I6, I9).
 *
 * @param rawResponse - Unparsed JSON body returned by Spotify Accounts.
 * @param prior - Existing stored Auth Session before refresh.
 * @param now - Current timestamp from the Clock port.
 * @returns Updated {@link AuthSession} or a `TOKEN_EXPIRED` {@link AuthError}.
 */
export function completeRefresh(rawResponse: unknown, prior: AuthSession, now: Date): Result<AuthSession, AuthError> {
  const parsed = TokenRefreshResponseSchema.safeParse(rawResponse);
  if (!parsed.success) {
    return err({
      exitCode: 2,
      code: "TOKEN_EXPIRED",
      message: "Invalid token refresh response from Spotify",
    });
  }

  const parsedScope =
    parsed.data.scope !== undefined ? parsed.data.scope.split(/\s+/).filter((entry) => entry.length > 0) : [];
  const scope = parsedScope.length > 0 ? parsedScope : prior.scope;

  return ok({
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token ?? prior.refreshToken,
    expiresAt: now.getTime() + parsed.data.expires_in * 1000,
    scope,
  });
}

/**
 * Compute the idempotent {@link LogoutResult} (D17).
 *
 * @returns `{ status: "logged_out" }`.
 */
export function logout(): LogoutResult {
  return { status: "logged_out" };
}
