/**
 * Application configuration constants for the Spotify CLI.
 *
 * @module
 */

import { homedir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json";
import { OAUTH_REDIRECT_URI, REQUIRED_SCOPES, SPOTIFY_AUTHORIZE_URL } from "./auth/nouns.ts";
import { CACHE_MAX_ENTRIES } from "./cache/nouns.ts";

/** CLI version, derived directly from `package.json` (D14). */
export const VERSION: string = pkg.version;

/** Directory where CLI configuration and tokens are stored (`~/.spotify-cli`). */
export const CONFIG_DIR = join(homedir(), ".spotify-cli");

/** Path to the stored OAuth tokens file. */
export const TOKENS_PATH = join(CONFIG_DIR, "tokens.json");

/** Path to the general config file (stores client ID, etc.). */
export const CONFIG_PATH = join(CONFIG_DIR, "config.json");

/** Path to the metadata cache file. */
export const CACHE_PATH = join(CONFIG_DIR, "cache.json");

/** Maximum number of entries stored in the metadata cache (D8). */
export const CACHE_MAX_SIZE = CACHE_MAX_ENTRIES;

/** Spotify Accounts authorization endpoint. */
export const SPOTIFY_AUTH_URL = SPOTIFY_AUTHORIZE_URL;

/** Spotify Accounts token exchange endpoint. */
export const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";

/** Spotify Web API v1 base URL. */
export const SPOTIFY_API_BASE = "https://api.spotify.com/v1";

/** OAuth redirect URI for the local callback server. */
export const REDIRECT_URI = OAUTH_REDIRECT_URI;

/** Port used by the local OAuth callback server. */
export const CALLBACK_PORT = 8888;

/** Space-separated list of all 16 OAuth scopes requested during login (D19). */
export const SCOPES: string = REQUIRED_SCOPES.join(" ");
