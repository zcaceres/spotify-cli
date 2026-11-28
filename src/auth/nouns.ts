import type { Nominal } from "../shared/types.ts";

/**
 * Spotify Developer application Client ID.
 */
export type ClientId = Nominal<string, "ClientId">;

/**
 * Construct a nominal {@link ClientId} from a validated non-empty string.
 *
 * @param id - Validated Spotify Client ID string.
 * @returns Nominal {@link ClientId}.
 */
export const ClientId = (id: string): ClientId => id as ClientId;

/** Spotify Accounts authorization endpoint. */
export const SPOTIFY_AUTHORIZE_URL = "https://accounts.spotify.com/authorize";

/** Local OAuth redirect URI bound during interactive PKCE login. */
export const OAUTH_REDIRECT_URI = "http://127.0.0.1:8888/callback";

/** Proactive token expiry buffer in milliseconds (60 seconds). */
export const EXPIRY_BUFFER_MS = 60_000;

/**
 * All 16 OAuth scopes requested during PKCE login (D19).
 */
export const REQUIRED_SCOPES: readonly string[] = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-read-private",
  "user-read-email",
  "user-read-recently-played",
  "user-top-read",
  "user-library-read",
  "user-library-modify",
  "user-follow-read",
  "user-follow-modify",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-public",
  "playlist-modify-private",
  "user-read-playback-position",
] as const;

/** Persisted Spotify Developer Client Config (`~/.spotify-cli/config.json`). */
export type ClientConfig = {
  /** Saved Spotify app Client ID. */
  readonly clientId: ClientId;
};

/** Persisted OAuth 2.0 PKCE Auth Session (`~/.spotify-cli/tokens.json`). */
export type AuthSession = {
  /** Bearer access token for Spotify Web API requests. */
  readonly accessToken: string;
  /** Refresh token used to obtain new access tokens. */
  readonly refreshToken: string;
  /** Unix timestamp in milliseconds when the access token expires. */
  readonly expiresAt: number;
  /** Granted OAuth scopes as an array of scope strings. */
  readonly scope: readonly string[];
};

/** Result of reading the persisted Auth Session from local storage. */
export type StoredSessionRead =
  | { readonly kind: "missing" }
  | { readonly kind: "corrupted"; readonly reason: string }
  | { readonly kind: "present"; readonly session: AuthSession };

/** PKCE code verifier and S256 code challenge pair. */
export type PkceChallenge = {
  /** Secret code verifier kept locally for token exchange. */
  readonly verifier: string;
  /** Base64url SHA-256 challenge sent in the authorize URL. */
  readonly challenge: string;
};

/** Raw OAuth redirect parameters received from a callback. */
export type OAuthCallback = {
  /** Authorization code returned by Spotify. */
  readonly code?: string;
  /** CSRF state echoed back by Spotify. */
  readonly state?: string;
  /** OAuth error string returned by Spotify on denial or failure. */
  readonly error?: string;
};

/** Validated OAuth callback payload after CSRF verification. */
export type ValidatedCallback = {
  /** Verified authorization code. */
  readonly code: string;
  /** Verified CSRF state. */
  readonly state: string;
};

/** Pending PKCE login plan constructed before waiting for a callback. */
export type LoginPlan = {
  /** Resolved Client ID used for this login flow. */
  readonly clientId: ClientId;
  /** Full Spotify authorize URL to open or print. */
  readonly authorizeUrl: string;
  /** Expected CSRF state parameter. */
  readonly state: string;
  /** PKCE verifier needed to exchange the authorization code. */
  readonly codeVerifier: string;
};

/** Machine-readable error codes emitted by the auth context. */
export type AuthErrorCode =
  | "INVALID_ARGUMENT"
  | "MISSING_CLIENT_ID"
  | "NOT_LOGGED_IN"
  | "TOKEN_EXPIRED"
  | "TOKEN_CORRUPTED"
  | "OAUTH_FAILED"
  | "NETWORK_ERROR";

/** Request payload sent to Spotify Accounts to refresh an access token. */
export type RefreshRequest = {
  /** Current stored refresh token. */
  readonly refreshToken: string;
  /** Resolved Spotify app Client ID. */
  readonly clientId: ClientId;
};

/** Raw response returned by an authenticated Spotify Web API request. */
export type AuthedHttpResponse = {
  /** HTTP status code returned by Spotify Web API. */
  readonly status: number;
  /** Optional parsed JSON body. */
  readonly body?: unknown;
};

/** Exit codes emitted by the auth context (`1` args, `2` auth, `4` network). */
export type AuthExitCode = 1 | 2 | 4;

/** Structured domain error returned by auth verbs and ports. */
export type AuthError = {
  /** CLI exit code (`1`, `2`, or `4`). */
  readonly exitCode: AuthExitCode;
  /** Machine-readable error code. */
  readonly code: AuthErrorCode;
  /** Human-readable error explanation. */
  readonly message: string;
};

/** Output contract for `auth status` (always exits `0`, D17). */
export type AuthStatusResult =
  | { readonly status: "not_logged_in" }
  | { readonly status: "corrupted"; readonly error: "TOKEN_CORRUPTED" }
  | { readonly status: "valid"; readonly expires_at: number; readonly scope: readonly string[] }
  | { readonly status: "expired"; readonly expires_at: number; readonly scope: readonly string[] };

/** Output contract for `auth login` (D12, I9). */
export type LoginResult = {
  /** Fixed status indicator. */
  readonly status: "logged_in";
  /** Unix timestamp in milliseconds when the access token expires. */
  readonly expires_at: number;
  /** Granted OAuth scopes. */
  readonly scope: readonly string[];
};

/** Output contract for `auth logout` (D17). */
export type LogoutResult = {
  /** Fixed status indicator. */
  readonly status: "logged_out";
};

/** Supported CLI output formats (D1). */
export type OutputFormat = "json" | "text";
