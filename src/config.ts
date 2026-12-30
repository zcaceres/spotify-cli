/**
 * Application configuration constants for the Spotify CLI.
 *
 * @module
 */

import pkg from "../package.json";

/** CLI version, derived directly from `package.json` (D14). */
export const VERSION: string = pkg.version;

/** Spotify Accounts token exchange endpoint. */
export const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";

/** Spotify Web API v1 base URL. */
export const SPOTIFY_API_BASE = "https://api.spotify.com/v1";

/** Port used by the local OAuth callback server. */
export const CALLBACK_PORT = 8888;
