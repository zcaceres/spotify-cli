import { type BrowserMock, createBrowserMock } from "../src/integrations/browser/mock.ts";
import { type CallbackServerMock, createCallbackServerMock } from "../src/integrations/callback-server/mock.ts";
import { type ClockMock, createClockMock } from "../src/integrations/clock/mock.ts";
import { createLocalStoreMock, type LocalStoreMock } from "../src/integrations/local-store/mock.ts";
import { createSpotifyAccountsMock, type SpotifyAccountsMock } from "../src/integrations/spotify-accounts/mock.ts";
import { createSpotifyApiMock, type SpotifyApiMock } from "../src/integrations/spotify-api/mock.ts";
import { createTerminalMock, type TerminalMock } from "../src/integrations/terminal/mock.ts";

/**
 * The outside world, as the harness plays it: one in-memory mock per external system, each in
 * `src/integrations/<system>/mock.ts`, starting from its fixtures. Contexts never see the world;
 * a command hands each verb or query only the ports and payloads it needs.
 */
export type World = {
  /** Controllable clock mock. */
  readonly clock: ClockMock;
  /** In-memory mock of `~/.spotify-cli/` files and `SPOTIFY_CLIENT_ID` env. */
  readonly store: LocalStoreMock;
  /** In-memory mock of the local `127.0.0.1:8888/callback` server. */
  readonly callbackServer: CallbackServerMock;
  /** In-memory mock of the OS browser opener. */
  readonly browser: BrowserMock;
  /** In-memory mock of Spotify Accounts OAuth token exchange, refresh & PKCE generator. */
  readonly spotifyAccounts: SpotifyAccountsMock;
  /** In-memory mock of the Spotify Web API. */
  readonly spotifyApi: SpotifyApiMock;
  /** In-memory mock of terminal `stdin` for headless `--no-browser` paste. */
  readonly terminal: TerminalMock;
  /** Per-command global `--no-cache` bypass flag set by the harness session (CA-6, D47). */
  readonly noCache?: boolean;
};

/**
 * Create a fresh harness {@link World} initialized to its fixtures.
 *
 * @returns A new {@link World} instance.
 */
export const createWorld = (): World => ({
  clock: createClockMock(),
  store: createLocalStoreMock(),
  callbackServer: createCallbackServerMock(),
  browser: createBrowserMock(),
  spotifyAccounts: createSpotifyAccountsMock(),
  spotifyApi: createSpotifyApiMock(),
  terminal: createTerminalMock(),
});
