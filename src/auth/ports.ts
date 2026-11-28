import type { Result } from "../shared/types.ts";
import type {
  AuthError,
  AuthedHttpResponse,
  AuthSession,
  ClientConfig,
  ClientId,
  OAuthCallback,
  PkceChallenge,
  RefreshRequest,
  StoredSessionRead,
} from "./nouns.ts";

/** Port to read the current timestamp. */
export type Now = () => Date;

/** Port to read the persisted Auth Session from local storage. */
export type ReadSession = () => Promise<StoredSessionRead>;

/** Port to persist an Auth Session atomically with `0o600` permissions. */
export type WriteSession = (session: AuthSession) => Promise<void>;

/** Port to delete the persisted Auth Session idempotently while preserving Client Config. */
export type DeleteSession = () => Promise<void>;

/** Port to read persisted Client Config if present. */
export type ReadClientConfig = () => Promise<ClientConfig | undefined>;

/** Port to persist Client Config atomically with `0o600` permissions. */
export type WriteClientConfig = (config: ClientConfig) => Promise<void>;

/** Port to read the `SPOTIFY_CLIENT_ID` environment variable. */
export type ReadEnvClientId = () => string | undefined;

/** Port to generate PKCE verifier/challenge and CSRF state. */
export type GeneratePkce = () => Promise<{ readonly pkce: PkceChallenge; readonly state: string }>;

/** Port to open the authorize URL in the user's system browser. */
export type OpenBrowser = (url: string) => Promise<Result<void, string>>;

/** Handle returned when the local OAuth callback server is bound and listening. */
export type CallbackListener = {
  /** Await the first non-stray callback or timeout. */
  readonly wait: () => Promise<Result<OAuthCallback, AuthError>>;
};

/** Port to bind the local OAuth callback server (`127.0.0.1:8888/callback`). */
export type StartCallbackServer = (expectedState: string) => Promise<Result<CallbackListener, AuthError>>;

/** Port to read a pasted redirect callback URL line from `stdin` in `--no-browser` mode. */
export type ReadCallbackUrl = () => Promise<Result<string, AuthError>>;

/** Request payload sent to Spotify Accounts to exchange an authorization code. */
export type TokenExchangeRequest = {
  /** Authorization code received from Spotify. */
  readonly code: string;
  /** Redirect URI matching the authorize request. */
  readonly redirectUri: string;
  /** Resolved Spotify Client ID. */
  readonly clientId: ClientId;
  /** PKCE code verifier paired with the code challenge. */
  readonly codeVerifier: string;
};

/** Port to exchange an OAuth authorization code for tokens at Spotify Accounts. */
export type ExchangeAuthCode = (request: TokenExchangeRequest) => Promise<Result<unknown, AuthError>>;

/** Port to refresh an expired access token at Spotify Accounts (`grant_type=refresh_token`). */
export type RefreshAccessToken = (request: RefreshRequest) => Promise<Result<unknown, AuthError>>;

/** Port to send an authenticated request to Spotify Web API. */
export type SendAuthedRequest = (accessToken: string, path: string) => Promise<Result<AuthedHttpResponse, AuthError>>;
