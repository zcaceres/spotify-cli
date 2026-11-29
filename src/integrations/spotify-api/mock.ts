import { HTTP_TIMEOUT_MS, type HttpError, type RawHttpResponse } from "../../http/nouns.ts";
import type { SendHttpRequest } from "../../http/ports.ts";
import { PLAYBACK_ADDITIONAL_TYPES, type RecentQuery } from "../../playback/nouns.ts";
import type {
  GetCurrentlyPlaying,
  GetDevices,
  GetPlaybackState,
  GetQueue,
  GetRecentlyPlayed,
  PausePlayback,
  SeekToPosition,
  SetRepeat,
  SetShuffle,
  SetVolume,
  SkipToNext,
  SkipToPrevious,
  TransferPlayback,
} from "../../playback/ports.ts";
import { classifyPlaybackError } from "../../playback/verbs.ts";
import { err, ok, type Result } from "../../shared/types.ts";

type QueuedOutcome =
  | { readonly kind: "status"; readonly status: number; readonly retryAfter?: string }
  | { readonly kind: "timeout" }
  | { readonly kind: "network" };

type QueuedPlaybackError = {
  readonly status: number;
  readonly reason?: string;
  readonly message?: string;
};

/** Scriptable playback fixture state for {@link SpotifyApiMock}. */
export type PlaybackFixtureMode = "track" | "paused" | "episode" | "ad" | "idle" | "malformed";

/** Scriptable devices fixture state for {@link SpotifyApiMock}. */
export type DevicesFixtureMode = "default" | "empty";

/** Scriptable queue fixture state for {@link SpotifyApiMock}. */
export type QueueFixtureMode = "default" | "episode" | "empty";

/** Scriptable play history fixture state for {@link SpotifyApiMock}. */
export type RecentFixtureMode = "default" | "empty";

const FIXTURE_TRACK_1 = {
  type: "track",
  id: "4cOdK2wGLETKBW3PvgPWqT",
  uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
  name: "Never Gonna Give You Up",
  artists: [{ name: "Rick Astley" }],
  album: { name: "Whenever You Need Somebody" },
  duration_ms: 213573,
} as const;

const FIXTURE_TRACK_2 = {
  type: "track",
  id: "2WfaOiMkCvy7F5fcp2zZ8L",
  uri: "spotify:track:2WfaOiMkCvy7F5fcp2zZ8L",
  name: "Take On Me",
  artists: [{ name: "a-ha" }],
  album: { name: "Hunting High and Low" },
  duration_ms: 225280,
} as const;

const FIXTURE_EPISODE_1 = {
  type: "episode",
  id: "512ojhOuo1ktJprKbVcKyQ",
  uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
  name: "Episode 1: Distributed Systems",
  show: { name: "Systems Podcast" },
  duration_ms: 1800000,
} as const;

const FIXTURE_DEVICE_MAC = {
  id: "dev_macbook",
  name: "MacBook Pro",
  type: "Computer",
  is_active: true,
  is_restricted: false,
  volume_percent: 75,
} as const;

const FIXTURE_DEVICE_PHONE = {
  id: "dev_phone",
  name: "iPhone",
  type: "Smartphone",
  is_active: false,
  is_restricted: true,
  volume_percent: null,
} as const;

/** In-memory mock of the Spotify Web API supporting HTTP resilience tests and playback fixtures. */
export type SpotifyApiMock = {
  /** Execute an authenticated request against the mocked Spotify Web API. */
  readonly request: SendHttpRequest;
  /** Fetch mocked `GET /me/player?additional_types=track,episode` payload (`undefined` on `204`). */
  readonly getPlaybackState: GetPlaybackState;
  /** Fetch mocked `GET /me/player/currently-playing?additional_types=track,episode` payload (`undefined` on `204`). */
  readonly getCurrentlyPlaying: GetCurrentlyPlaying;
  /** Fetch mocked `GET /me/player/devices` payload. */
  readonly getDevices: GetDevices;
  /** Fetch mocked `GET /me/player/queue` payload. */
  readonly getQueue: GetQueue;
  /** Fetch mocked `GET /me/player/recently-played` payload. */
  readonly getRecentlyPlayed: GetRecentlyPlayed;
  /** Execute mocked `PUT /me/player/pause`. */
  readonly pausePlayback: PausePlayback;
  /** Execute mocked `POST /me/player/next`. */
  readonly skipToNext: SkipToNext;
  /** Execute mocked `POST /me/player/previous`. */
  readonly skipToPrevious: SkipToPrevious;
  /** Execute mocked `PUT /me/player/seek`. */
  readonly seekToPosition: SeekToPosition;
  /** Execute mocked `PUT /me/player/volume`. */
  readonly setVolume: SetVolume;
  /** Execute mocked `PUT /me/player/shuffle`. */
  readonly setShuffle: SetShuffle;
  /** Execute mocked `PUT /me/player/repeat`. */
  readonly setRepeat: SetRepeat;
  /** Execute mocked `PUT /me/player` transfer. */
  readonly transferPlayback: TransferPlayback;
  /** Queue an HTTP status code (with optional `Retry-After` header value) for the next request. */
  readonly queueStatus: (status: number, retryAfter?: string) => void;
  /** Queue a Spotify playback error with status, optional reason, and optional message. */
  readonly queuePlaybackReason: (status: number, reason?: string, message?: string) => void;
  /** Queue a 15-second request timeout for the next request. */
  readonly queueTimeout: () => void;
  /** Queue a transport network error for the next request. */
  readonly queueNetworkError: () => void;
  /** Switch the mocked playback fixture mode. */
  readonly setPlaybackMode: (mode: PlaybackFixtureMode) => void;
  /** Switch the mocked devices fixture mode. */
  readonly setDevicesMode: (mode: DevicesFixtureMode) => void;
  /** Switch the mocked queue fixture mode. */
  readonly setQueueMode: (mode: QueueFixtureMode) => void;
  /** Switch the mocked play history fixture mode. */
  readonly setRecentMode: (mode: RecentFixtureMode) => void;
  /** Return the last `METHOD <path>` recorded by playback endpoints. */
  readonly lastQuery: () => string;
  /** Total number of requests sent to the mock so far. */
  readonly callCount: () => number;
};

function buildPlaybackPayload(mode: PlaybackFixtureMode, includeFullState: boolean): unknown {
  if (mode === "idle") return undefined;
  if (mode === "malformed") return { broken: true };

  const base =
    mode === "track"
      ? { is_playing: true, currently_playing_type: "track", progress_ms: 42000, item: FIXTURE_TRACK_1 }
      : mode === "paused"
        ? { is_playing: false, currently_playing_type: "track", progress_ms: 42000, item: FIXTURE_TRACK_1 }
        : mode === "episode"
          ? { is_playing: true, currently_playing_type: "episode", progress_ms: 120000, item: FIXTURE_EPISODE_1 }
          : { is_playing: true, currently_playing_type: "ad", progress_ms: 5000, item: null };

  if (!includeFullState) return base;
  return {
    ...base,
    device: FIXTURE_DEVICE_MAC,
    shuffle_state: false,
    repeat_state: "off",
  };
}

function buildRecentQueryString(query: RecentQuery): string {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.after !== undefined) params.set("after", String(query.after));
  if (query.before !== undefined) params.set("before", String(query.before));
  const qs = params.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

/**
 * Create an in-memory {@link SpotifyApiMock}.
 *
 * @returns Fresh {@link SpotifyApiMock}.
 */
export function createSpotifyApiMock(): SpotifyApiMock {
  const queue: QueuedOutcome[] = [];
  const playbackErrors: QueuedPlaybackError[] = [];
  let calls = 0;
  let playbackMode: PlaybackFixtureMode = "track";
  let devicesMode: DevicesFixtureMode = "default";
  let queueMode: QueueFixtureMode = "default";
  let recentMode: RecentFixtureMode = "default";
  let recordedLastQuery = "none";

  const nextPlaybackError = (path: string) => {
    const queued = playbackErrors.shift();
    if (queued === undefined) return undefined;
    const body = {
      error: {
        status: queued.status,
        ...(queued.reason !== undefined ? { reason: queued.reason } : {}),
        ...(queued.message !== undefined ? { message: queued.message } : {}),
      },
    };
    return classifyPlaybackError(queued.status, body, path);
  };

  const withDeviceQuery = (base: string, deviceId?: string): string => {
    if (deviceId === undefined) return base;
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}device_id=${encodeURIComponent(deviceId)}`;
  };

  const request: SendHttpRequest = async (accessToken, path): Promise<Result<RawHttpResponse, HttpError>> => {
    if (!accessToken || !path.startsWith("/")) {
      throw new Error(`Contract mismatch: invalid Spotify API request (path="${path}")`);
    }
    calls += 1;

    const next = queue.shift();
    if (next === undefined) {
      return ok({
        status: 200,
        contentType: "application/json",
        body: { ok: true, path, token: accessToken },
      });
    }

    switch (next.kind) {
      case "timeout":
        return err({
          exitCode: 4,
          code: "NETWORK_ERROR",
          message: `Request timed out after ${HTTP_TIMEOUT_MS}ms`,
        });
      case "network":
        return err({
          exitCode: 4,
          code: "NETWORK_ERROR",
          message: "Network error: ECONNRESET",
        });
      case "status": {
        if (next.status === 204) {
          return ok({ status: 204 });
        }
        if (next.status >= 200 && next.status < 300) {
          return ok({
            status: next.status,
            contentType: "application/json",
            body: { ok: true, path, token: accessToken },
          });
        }
        return ok({
          status: next.status,
          contentType: "application/json",
          body: { error: { status: next.status, message: `HTTP ${next.status}` } },
          ...(next.retryAfter !== undefined ? { retryAfter: next.retryAfter } : {}),
        });
      }
      default:
        return next satisfies never;
    }
  };

  const getPlaybackState: GetPlaybackState = async () => {
    calls += 1;
    recordedLastQuery = `GET /me/player?additional_types=${PLAYBACK_ADDITIONAL_TYPES}`;
    const queuedErr = nextPlaybackError("/me/player");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(buildPlaybackPayload(playbackMode, true));
  };

  const getCurrentlyPlaying: GetCurrentlyPlaying = async () => {
    calls += 1;
    recordedLastQuery = `GET /me/player/currently-playing?additional_types=${PLAYBACK_ADDITIONAL_TYPES}`;
    const queuedErr = nextPlaybackError("/me/player/currently-playing");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(buildPlaybackPayload(playbackMode, false));
  };

  const getDevices: GetDevices = async () => {
    calls += 1;
    recordedLastQuery = "GET /me/player/devices";
    const queuedErr = nextPlaybackError("/me/player/devices");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok({
      devices: devicesMode === "empty" ? [] : [FIXTURE_DEVICE_MAC, FIXTURE_DEVICE_PHONE],
    });
  };

  const getQueue: GetQueue = async () => {
    calls += 1;
    recordedLastQuery = "GET /me/player/queue";
    const queuedErr = nextPlaybackError("/me/player/queue");
    if (queuedErr !== undefined) return err(queuedErr);
    if (queueMode === "empty") {
      return ok({ currently_playing: null, queue: [] });
    }
    if (queueMode === "episode") {
      return ok({
        currently_playing: FIXTURE_TRACK_1,
        queue: [FIXTURE_TRACK_2, FIXTURE_EPISODE_1],
      });
    }
    return ok({
      currently_playing: FIXTURE_TRACK_1,
      queue: [FIXTURE_TRACK_2],
    });
  };

  const getRecentlyPlayed: GetRecentlyPlayed = async (query) => {
    calls += 1;
    recordedLastQuery = `GET /me/player/recently-played${buildRecentQueryString(query)}`;
    const queuedErr = nextPlaybackError("/me/player/recently-played");
    if (queuedErr !== undefined) return err(queuedErr);
    if (recentMode === "empty") {
      return ok({ items: [] });
    }
    return ok({
      items: [{ played_at: "2026-01-05T08:45:00.000Z", track: FIXTURE_TRACK_1 }],
    });
  };

  const pausePlayback: PausePlayback = async (deviceId) => {
    calls += 1;
    recordedLastQuery = `PUT ${withDeviceQuery("/me/player/pause", deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/pause");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const skipToNext: SkipToNext = async (deviceId) => {
    calls += 1;
    recordedLastQuery = `POST ${withDeviceQuery("/me/player/next", deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/next");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const skipToPrevious: SkipToPrevious = async (deviceId) => {
    calls += 1;
    recordedLastQuery = `POST ${withDeviceQuery("/me/player/previous", deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/previous");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const seekToPosition: SeekToPosition = async (request) => {
    calls += 1;
    recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/seek?position_ms=${request.positionMs}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/seek");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const setVolume: SetVolume = async (request) => {
    calls += 1;
    recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/volume?volume_percent=${request.volumePercent}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/volume");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const setShuffle: SetShuffle = async (request) => {
    calls += 1;
    recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/shuffle?state=${request.state}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/shuffle");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const setRepeat: SetRepeat = async (request) => {
    calls += 1;
    recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/repeat?state=${request.state}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/repeat");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const transferPlayback: TransferPlayback = async (request) => {
    calls += 1;
    const payload =
      request.play === undefined
        ? { device_ids: [request.deviceId] }
        : { device_ids: [request.deviceId], play: request.play };
    recordedLastQuery = `PUT /me/player ${JSON.stringify(payload)}`;
    const queuedErr = nextPlaybackError("/me/player");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  return {
    request,
    getPlaybackState,
    getCurrentlyPlaying,
    getDevices,
    getQueue,
    getRecentlyPlayed,
    pausePlayback,
    skipToNext,
    skipToPrevious,
    seekToPosition,
    setVolume,
    setShuffle,
    setRepeat,
    transferPlayback,
    queueStatus: (status, retryAfter) => {
      queue.push(retryAfter === undefined ? { kind: "status", status } : { kind: "status", status, retryAfter });
    },
    queuePlaybackReason: (status, reason, message) => {
      playbackErrors.push({
        status,
        ...(reason !== undefined ? { reason } : {}),
        ...(message !== undefined ? { message } : {}),
      });
    },
    queueTimeout: () => {
      queue.push({ kind: "timeout" });
    },
    queueNetworkError: () => {
      queue.push({ kind: "network" });
    },
    setPlaybackMode: (mode) => {
      playbackMode = mode;
    },
    setDevicesMode: (mode) => {
      devicesMode = mode;
    },
    setQueueMode: (mode) => {
      queueMode = mode;
    },
    setRecentMode: (mode) => {
      recentMode = mode;
    },
    lastQuery: () => recordedLastQuery,
    callCount: () => calls,
  };
}
