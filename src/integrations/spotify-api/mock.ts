import { HTTP_TIMEOUT_MS, type HttpError, type RawHttpResponse } from "../../http/nouns.ts";
import type { SendHttpRequest } from "../../http/ports.ts";
import { PLAYBACK_ADDITIONAL_TYPES, type RecentQuery } from "../../playback/nouns.ts";
import type {
  GetCurrentlyPlaying,
  GetDevices,
  GetPlaybackState,
  GetQueue,
  GetRecentlyPlayed,
} from "../../playback/ports.ts";
import { err, ok, type Result } from "../../shared/types.ts";

type QueuedOutcome =
  | { readonly kind: "status"; readonly status: number; readonly retryAfter?: string }
  | { readonly kind: "timeout" }
  | { readonly kind: "network" };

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
  /** Queue an HTTP status code (with optional `Retry-After` header value) for the next request. */
  readonly queueStatus: (status: number, retryAfter?: string) => void;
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
  let calls = 0;
  let playbackMode: PlaybackFixtureMode = "track";
  let devicesMode: DevicesFixtureMode = "default";
  let queueMode: QueueFixtureMode = "default";
  let recentMode: RecentFixtureMode = "default";
  let recordedLastQuery = "none";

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
    return ok(buildPlaybackPayload(playbackMode, true));
  };

  const getCurrentlyPlaying: GetCurrentlyPlaying = async () => {
    calls += 1;
    recordedLastQuery = `GET /me/player/currently-playing?additional_types=${PLAYBACK_ADDITIONAL_TYPES}`;
    return ok(buildPlaybackPayload(playbackMode, false));
  };

  const getDevices: GetDevices = async () => {
    calls += 1;
    recordedLastQuery = "GET /me/player/devices";
    return ok({
      devices: devicesMode === "empty" ? [] : [FIXTURE_DEVICE_MAC, FIXTURE_DEVICE_PHONE],
    });
  };

  const getQueue: GetQueue = async () => {
    calls += 1;
    recordedLastQuery = "GET /me/player/queue";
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
    if (recentMode === "empty") {
      return ok({ items: [] });
    }
    return ok({
      items: [{ played_at: "2026-01-05T08:45:00.000Z", track: FIXTURE_TRACK_1 }],
    });
  };

  return {
    request,
    getPlaybackState,
    getCurrentlyPlaying,
    getDevices,
    getQueue,
    getRecentlyPlayed,
    queueStatus: (status, retryAfter) => {
      queue.push(retryAfter === undefined ? { kind: "status", status } : { kind: "status", status, retryAfter });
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
