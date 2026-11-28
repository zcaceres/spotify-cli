import { OAUTH_REDIRECT_URI, REQUIRED_SCOPES } from "../../auth/nouns.ts";
import type { ExchangeAuthCode, GeneratePkce } from "../../auth/ports.ts";
import { err, ok } from "../../shared/types.ts";

type NextExchangeFailure =
  | { readonly kind: "none" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "network" };

/** In-memory mock of Spotify Accounts OAuth token endpoints and deterministic PKCE generation. */
export type SpotifyAccountsMock = {
  /** Deterministic PKCE challenge and CSRF state generator for repeatable scenarios. */
  readonly generatePkce: GeneratePkce;
  /** Exchange an authorization code for tokens (validates request contract strictly). */
  readonly exchangeAuthCode: ExchangeAuthCode;
  /** Make the next token exchange fail with an HTTP error status. */
  readonly failNextExchangeHttp: (status: number) => void;
  /** Make the next token exchange fail with a network error. */
  readonly failNextExchangeNetwork: () => void;
};

/**
 * Create an in-memory {@link SpotifyAccountsMock}.
 *
 * @returns Fresh {@link SpotifyAccountsMock}.
 */
export function createSpotifyAccountsMock(): SpotifyAccountsMock {
  let pkceCounter = 0;
  let tokenCounter = 0;
  let nextFailure: NextExchangeFailure = { kind: "none" };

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

      const failure = nextFailure;
      nextFailure = { kind: "none" };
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
    failNextExchangeHttp: (status) => {
      nextFailure = { kind: "http", status };
    },
    failNextExchangeNetwork: () => {
      nextFailure = { kind: "network" };
    },
  };
}
