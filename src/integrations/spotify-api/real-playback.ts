import { spotifyFetch as defaultFetch, type FetchFn } from "../../api/client.js";
import { ErrorCode, SpotifyCliError } from "../../errors.js";
import { PLAYBACK_ADDITIONAL_TYPES, type PlaybackError } from "../../playback/nouns.ts";
import type {
  AddToQueue,
  GetCurrentlyPlaying,
  GetDevices,
  GetPlaybackState,
  GetQueue,
  GetRecentlyPlayed,
  LookupItemSummary,
  PausePlayback,
  SearchTopItem,
  SeekToPosition,
  SetRepeat,
  SetShuffle,
  SetVolume,
  SkipToNext,
  SkipToPrevious,
  StartPlayback,
  TransferPlayback,
} from "../../playback/ports.ts";
import type { ItemSummary } from "../../shared/entity.ts";
import { err, ok, type Result } from "../../shared/types.ts";
import { ENTITY_PLURAL_PATH, extractTopSearchSummary, parseItemSummary } from "./item-summary.ts";

/** Real Spotify Web API adapter implementing all `src/playback/` ports over a {@link FetchFn}. */
export type RealSpotifyPlayback = {
  /** `GET /me/player?additional_types=track,episode` */
  readonly getPlaybackState: GetPlaybackState;
  /** `GET /me/player/currently-playing?additional_types=track,episode` */
  readonly getCurrentlyPlaying: GetCurrentlyPlaying;
  /** `GET /me/player/devices` */
  readonly getDevices: GetDevices;
  /** `GET /me/player/queue` */
  readonly getQueue: GetQueue;
  /** `GET /me/player/recently-played` */
  readonly getRecentlyPlayed: GetRecentlyPlayed;
  /** `PUT /me/player/pause` */
  readonly pausePlayback: PausePlayback;
  /** `POST /me/player/next` */
  readonly skipToNext: SkipToNext;
  /** `POST /me/player/previous` */
  readonly skipToPrevious: SkipToPrevious;
  /** `PUT /me/player/seek` */
  readonly seekToPosition: SeekToPosition;
  /** `PUT /me/player/volume` */
  readonly setVolume: SetVolume;
  /** `PUT /me/player/shuffle` */
  readonly setShuffle: SetShuffle;
  /** `PUT /me/player/repeat` */
  readonly setRepeat: SetRepeat;
  /** `PUT /me/player` */
  readonly transferPlayback: TransferPlayback;
  /** `PUT /me/player/play` */
  readonly startPlayback: StartPlayback;
  /** `POST /me/player/queue` */
  readonly addToQueue: AddToQueue;
  /** `GET /search` returning the top normalized {@link ItemSummary}. */
  readonly searchTopItem: SearchTopItem;
  /** Single-item metadata lookup returning a normalized {@link ItemSummary}. */
  readonly lookupItemSummary: LookupItemSummary;
};

function toPlaybackError(e: unknown): PlaybackError | undefined {
  if (!(e instanceof SpotifyCliError)) return undefined;
  switch (e.details.code) {
    case ErrorCode.NO_ACTIVE_DEVICE:
      return { exitCode: 3, code: "NO_ACTIVE_DEVICE", message: e.message };
    case ErrorCode.PREMIUM_REQUIRED:
      return { exitCode: 3, code: "PREMIUM_REQUIRED", message: e.message };
    case ErrorCode.NOT_FOUND:
      return { exitCode: 3, code: "NOT_FOUND", message: e.message };
    case ErrorCode.FORBIDDEN:
      return { exitCode: 3, code: "FORBIDDEN", message: e.message };
    case ErrorCode.API_ERROR:
      return { exitCode: 3, code: "API_ERROR", message: e.message };
    default:
      return undefined;
  }
}

async function runPort<T>(fn: () => Promise<T>): Promise<Result<T, PlaybackError>> {
  try {
    return ok(await fn());
  } catch (e) {
    const mapped = toPlaybackError(e);
    if (mapped !== undefined) return err(mapped);
    throw e;
  }
}

/**
 * Create the real Spotify Web API playback adapter implementing all `src/playback/` ports (D6, D12, D13, D25, D26, D28, D29).
 *
 * @param fetch - Authenticated {@link FetchFn} (defaults to {@link defaultFetch}).
 * @returns {@link RealSpotifyPlayback} port implementation.
 */
export function createRealSpotifyPlayback(fetch: FetchFn = defaultFetch): RealSpotifyPlayback {
  return {
    getPlaybackState: () =>
      runPort(() =>
        fetch("/me/player", {
          params: { additional_types: PLAYBACK_ADDITIONAL_TYPES },
        }),
      ),

    getCurrentlyPlaying: () =>
      runPort(() =>
        fetch("/me/player/currently-playing", {
          params: { additional_types: PLAYBACK_ADDITIONAL_TYPES },
        }),
      ),

    getDevices: () => runPort(() => fetch("/me/player/devices")),

    getQueue: () => runPort(() => fetch("/me/player/queue")),

    getRecentlyPlayed: (query) =>
      runPort(() =>
        fetch("/me/player/recently-played", {
          params: {
            ...(query.limit !== undefined ? { limit: query.limit } : {}),
            ...(query.after !== undefined ? { after: query.after } : {}),
            ...(query.before !== undefined ? { before: query.before } : {}),
          },
        }),
      ),

    pausePlayback: (deviceId) =>
      runPort(async () => {
        await fetch("/me/player/pause", {
          method: "PUT",
          params: deviceId !== undefined ? { device_id: deviceId } : {},
        });
      }),

    skipToNext: (deviceId) =>
      runPort(async () => {
        await fetch("/me/player/next", {
          method: "POST",
          params: deviceId !== undefined ? { device_id: deviceId } : {},
        });
      }),

    skipToPrevious: (deviceId) =>
      runPort(async () => {
        await fetch("/me/player/previous", {
          method: "POST",
          params: deviceId !== undefined ? { device_id: deviceId } : {},
        });
      }),

    seekToPosition: (request) =>
      runPort(async () => {
        await fetch("/me/player/seek", {
          method: "PUT",
          params: {
            position_ms: request.positionMs,
            ...(request.deviceId !== undefined ? { device_id: request.deviceId } : {}),
          },
        });
      }),

    setVolume: (request) =>
      runPort(async () => {
        await fetch("/me/player/volume", {
          method: "PUT",
          params: {
            volume_percent: request.volumePercent,
            ...(request.deviceId !== undefined ? { device_id: request.deviceId } : {}),
          },
        });
      }),

    setShuffle: (request) =>
      runPort(async () => {
        await fetch("/me/player/shuffle", {
          method: "PUT",
          params: {
            state: request.state,
            ...(request.deviceId !== undefined ? { device_id: request.deviceId } : {}),
          },
        });
      }),

    setRepeat: (request) =>
      runPort(async () => {
        await fetch("/me/player/repeat", {
          method: "PUT",
          params: {
            state: request.state,
            ...(request.deviceId !== undefined ? { device_id: request.deviceId } : {}),
          },
        });
      }),

    transferPlayback: (request) =>
      runPort(async () => {
        const body =
          request.play === undefined
            ? { device_ids: [request.deviceId] }
            : { device_ids: [request.deviceId], play: request.play };
        await fetch("/me/player", { method: "PUT", body });
      }),

    startPlayback: (request) =>
      runPort(async () => {
        const body: Record<string, unknown> = {};
        if (request.contextUri !== undefined) body.context_uri = request.contextUri;
        if (request.uris !== undefined) body.uris = request.uris;
        if (request.offset !== undefined) body.offset = request.offset;
        if (request.positionMs !== undefined) body.position_ms = request.positionMs;
        await fetch("/me/player/play", {
          method: "PUT",
          params: request.deviceId !== undefined ? { device_id: request.deviceId } : {},
          ...(Object.keys(body).length > 0 ? { body } : {}),
        });
      }),

    addToQueue: (request) =>
      runPort(async () => {
        await fetch("/me/player/queue", {
          method: "POST",
          params: {
            uri: request.uri,
            ...(request.deviceId !== undefined ? { device_id: request.deviceId } : {}),
          },
        });
      }),

    searchTopItem: async (query, type) => {
      try {
        // Fetch 10 slots because Spotify /search can return leading null entries (PB-6, D2, I2)
        const raw = await fetch("/search", { params: { q: query, type, limit: 10 } });
        return extractTopSearchSummary(type, raw);
      } catch (e) {
        const mapped = toPlaybackError(e);
        if (mapped !== undefined) return err(mapped);
        throw e;
      }
    },

    lookupItemSummary: (type, id) =>
      runPort(async () => {
        const raw = await fetch(`/${ENTITY_PLURAL_PATH[type]}/${encodeURIComponent(id)}`);
        return parseItemSummary(type, raw);
      }),
  };
}
