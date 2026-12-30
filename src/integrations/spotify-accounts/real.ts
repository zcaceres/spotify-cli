import type { AuthError } from "../../auth/nouns.ts";
import { generateCodeChallenge, generateCodeVerifier, generateState } from "../../auth/pkce.ts";
import type { ExchangeAuthCode, GeneratePkce, RefreshAccessToken } from "../../auth/ports.ts";
import { SPOTIFY_TOKEN_URL } from "../../config.ts";
import { HTTP_TIMEOUT_MS } from "../../http/nouns.ts";
import { err, ok, type Result } from "../../shared/types.ts";

/** Real Spotify Accounts OAuth client implementing PKCE generation, code exchange, and token refresh. */
export type RealSpotifyAccounts = {
  /** Cryptographic PKCE code verifier/challenge and CSRF state generator. */
  readonly generatePkce: GeneratePkce;
  /** Exchange an OAuth authorization code at Spotify Accounts with a 15-second timeout. */
  readonly exchangeAuthCode: ExchangeAuthCode;
  /** Refresh an expired access token at Spotify Accounts with a 15-second timeout. */
  readonly refreshAccessToken: RefreshAccessToken;
};

/** Options for constructing {@link RealSpotifyAccounts}. */
export type RealSpotifyAccountsOptions = {
  /** Custom `fetch` implementation (defaults to `globalThis.fetch`). */
  readonly fetchFn?: typeof fetch;
  /** Request timeout in milliseconds (defaults to {@link HTTP_TIMEOUT_MS}). */
  readonly timeoutMs?: number;
};

/**
 * Create a real Spotify Accounts adapter enforcing the 15-second request timeout (D9, D11, I5).
 *
 * @param options - Optional fetch and timeout overrides.
 * @returns Configured {@link RealSpotifyAccounts}.
 */
export function createRealSpotifyAccounts(options: RealSpotifyAccountsOptions = {}): RealSpotifyAccounts {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? HTTP_TIMEOUT_MS;

  const generatePkce: GeneratePkce = async () => {
    const verifier = generateCodeVerifier();
    const challenge = await generateCodeChallenge(verifier);
    const state = generateState();
    return { pkce: { verifier, challenge }, state };
  };

  async function postTokenEndpoint(
    params: Record<string, string>,
    errorSpec: {
      readonly label: string;
      readonly errorCode: "OAUTH_FAILED" | "TOKEN_EXPIRED";
      readonly invalidJsonMessage: string;
    },
  ): Promise<Result<unknown, AuthError>> {
    let response: Response;
    try {
      response = await fetchFn(SPOTIFY_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      return err({
        exitCode: 4,
        code: "NETWORK_ERROR",
        message: `${errorSpec.label} failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      return err({
        exitCode: 2,
        code: errorSpec.errorCode,
        message: `${errorSpec.label} failed (${response.status}): ${body}`,
      });
    }

    try {
      return ok(await response.json());
    } catch {
      return err({
        exitCode: 2,
        code: errorSpec.errorCode,
        message: errorSpec.invalidJsonMessage,
      });
    }
  }

  const exchangeAuthCode: ExchangeAuthCode = (request) =>
    postTokenEndpoint(
      {
        grant_type: "authorization_code",
        code: request.code,
        redirect_uri: request.redirectUri,
        client_id: request.clientId,
        code_verifier: request.codeVerifier,
      },
      {
        label: "Token exchange",
        errorCode: "OAUTH_FAILED",
        invalidJsonMessage: "Invalid token response from Spotify",
      },
    );

  const refreshAccessToken: RefreshAccessToken = (request) =>
    postTokenEndpoint(
      {
        grant_type: "refresh_token",
        refresh_token: request.refreshToken,
        client_id: request.clientId,
      },
      {
        label: "Token refresh",
        errorCode: "TOKEN_EXPIRED",
        invalidJsonMessage: "Invalid token refresh response from Spotify",
      },
    );

  return { generatePkce, exchangeAuthCode, refreshAccessToken };
}
