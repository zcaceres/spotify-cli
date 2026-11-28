import type { SendAuthedRequest } from "../../auth/ports.ts";
import { ok } from "../../shared/types.ts";

/** In-memory mock of the Spotify Web API for authenticated request & refresh testing. */
export type SpotifyApiMock = {
  /** Execute an authenticated request against the mocked Spotify Web API. */
  readonly request: SendAuthedRequest;
  /** Queue an HTTP status code for the next request (defaults to `200`). */
  readonly queueStatus: (status: number) => void;
};

/**
 * Create an in-memory {@link SpotifyApiMock}.
 *
 * @returns Fresh {@link SpotifyApiMock}.
 */
export function createSpotifyApiMock(): SpotifyApiMock {
  const statusQueue: number[] = [];

  return {
    request: async (accessToken, path) => {
      if (!accessToken || !path.startsWith("/")) {
        throw new Error(`Contract mismatch: invalid Spotify API request (path="${path}")`);
      }
      const status = statusQueue.shift() ?? 200;
      if (status === 200) {
        return ok({ status, body: { ok: true, path, token: accessToken } });
      }
      return ok({ status, body: { error: { status, message: `HTTP ${status}` } } });
    },
    queueStatus: (status) => {
      statusQueue.push(status);
    },
  };
}
