import { OAUTH_REDIRECT_URI, REQUIRED_SCOPES } from "../../auth/nouns.ts";
import type { ExchangeAuthCode, GeneratePkce, RefreshAccessToken } from "../../auth/ports.ts";
import { err, ok } from "../../shared/types.ts";

type NextFailure =
  | { readonly kind: "none" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "network" };

/** Optional fields Spotify Accounts may omit from a token refresh payload. */
export type RefreshOmittableField = "refresh_token" | "scope";

/** In-memory mock of Spotify Accounts OAuth token endpoints and deterministic PKCE generation. */
export type SpotifyAccountsMock = {
  /** Deterministic PKCE challenge and CSRF state generator for repeatable scenarios. */
  readonly generatePkce: GeneratePkce;
  /** Exchange an authorization code for tokens (validates request contract strictly). */
  readonly exchangeAuthCode: ExchangeAuthCode;
  /** Refresh an expired access token using a refresh token (validates request contract strictly). */
  readonly refreshAccessToken: RefreshAccessToken;
  /** Make the next token exchange fail with an HTTP error status. */
  readonly failNextExchangeHttp: (status: number) => void;
  /** Make the next token exchange fail with a network error. */
  readonly failNextExchangeNetwork: () => void;
  /** Omit `refresh_token` or `scope` from the next token refresh response. */
  readonly omitNextRefreshField: (field: RefreshOmittableField) => void;
  /** Make the next token refresh fail with an HTTP error status. */
  readonly failNextRefreshHttp: (status: number) => void;
  /** Make the next token refresh fail with a network error. */
  readonly failNextRefreshNetwork: () => void;
};

/**
 * Create an in-memory {@link SpotifyAccountsMock}.
 *
 * @returns Fresh {@link SpotifyAccountsMock}.
 */
export function createSpotifyAccountsMock(): SpotifyAccountsMock {
  let pkceCounter = 0;
  let tokenCounter = 0;
  let nextExchangeFailure: NextFailure = { kind: "none" };
  let nextRefreshFailure: NextFailure = { kind: "none" };
  const omitOnNextRefresh = new Set<RefreshOmittableField>();

  return {
    generatePkce: async () => {
      pkceCounter += 1;
      return {
        pkce: {
          verifier: `mock_verifier_${pkceCounter}`,
          challenge: `mock_challenge_${pkceCounter}`,
        },
        state: `mock_state_${pkceCounter}`,
      };
    },
    exchangeAuthCode: async (request) => {
      if (request.redirectUri !== OAUTH_REDIRECT_URI) {
        throw new Error(`Contract mismatch: unexpected redirect_uri "${request.redirectUri}"`);
      }
      if (!request.code || !request.clientId || !request.codeVerifier) {
        throw new Error("Contract mismatch: missing required token exchange fields");
      }

      const failure = nextExchangeFailure;
      nextExchangeFailure = { kind: "none" };
      switch (failure.kind) {
        case "http":
          return err({
            exitCode: 2,
            code: "OAUTH_FAILED",
            message: `Token exchange failed (${failure.status}): invalid_grant`,
          });
        case "network":
          return err({
            exitCode: 4,
            code: "NETWORK_ERROR",
            message: "Token exchange failed: ECONNREFUSED",
          });
        case "none": {
          tokenCounter += 1;
          return ok({
            access_token: `mock_access_${tokenCounter}`,
            refresh_token: `mock_refresh_${tokenCounter}`,
            expires_in: 3600,
            scope: REQUIRED_SCOPES.join(" "),
          });
        }
        default:
          return failure satisfies never;
      }
    },
    refreshAccessToken: async (request) => {
      if (!request.refreshToken || !request.clientId) {
        throw new Error("Contract mismatch: missing required token refresh fields");
      }

      const failure = nextRefreshFailure;
      nextRefreshFailure = { kind: "none" };
      switch (failure.kind) {
        case "http":
          omitOnNextRefresh.clear();
          return err({
            exitCode: 2,
            code: "TOKEN_EXPIRED",
            message: `Token refresh failed (${failure.status}): invalid_grant`,
          });
        case "network":
          omitOnNextRefresh.clear();
          return err({
            exitCode: 4,
            code: "NETWORK_ERROR",
            message: "Token refresh failed: ECONNREFUSED",
          });
        case "none": {
          tokenCounter += 1;
          const omitRefreshToken = omitOnNextRefresh.has("refresh_token");
          const omitScope = omitOnNextRefresh.has("scope");
          omitOnNextRefresh.clear();
          return ok({
            access_token: `mock_access_${tokenCounter}`,
            expires_in: 3600,
            ...(omitRefreshToken ? {} : { refresh_token: `mock_refresh_${tokenCounter}` }),
            ...(omitScope ? {} : { scope: REQUIRED_SCOPES.join(" ") }),
          });
        }
        default:
          return failure satisfies never;
      }
    },
    failNextExchangeHttp: (status) => {
      nextExchangeFailure = { kind: "http", status };
    },
    failNextExchangeNetwork: () => {
      nextExchangeFailure = { kind: "network" };
    },
    omitNextRefreshField: (field) => {
      omitOnNextRefresh.add(field);
    },
    failNextRefreshHttp: (status) => {
      nextRefreshFailure = { kind: "http", status };
    },
    failNextRefreshNetwork: () => {
      nextRefreshFailure = { kind: "network" };
    },
  };
}
