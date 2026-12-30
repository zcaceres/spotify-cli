/**
 * Playback mock port implementations for `src/integrations/spotify-api/mock.ts`.
 *
 * @internal
 * @module
 */

import { PLAYBACK_ADDITIONAL_TYPES, type RecentQuery } from "../../playback/nouns.ts";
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
import { err, ok } from "../../shared/types.ts";
import type { PlaybackFixtureMode } from "./mock.ts";
import {
  FIXTURE_CATALOG,
  FIXTURE_DEVICE_MAC,
  FIXTURE_DEVICE_PHONE,
  FIXTURE_EPISODE_1,
  FIXTURE_TRACK_1,
  FIXTURE_TRACK_2,
} from "./mock-fixtures.ts";
import { type MockState, nextPlaybackError, withDeviceQuery } from "./mock-state.ts";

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

/** @internal */
export function createPlaybackMockPorts(state: MockState): {
  readonly getPlaybackState: GetPlaybackState;
  readonly getCurrentlyPlaying: GetCurrentlyPlaying;
  readonly getDevices: GetDevices;
  readonly getQueue: GetQueue;
  readonly getRecentlyPlayed: GetRecentlyPlayed;
  readonly pausePlayback: PausePlayback;
  readonly skipToNext: SkipToNext;
  readonly skipToPrevious: SkipToPrevious;
  readonly seekToPosition: SeekToPosition;
  readonly setVolume: SetVolume;
  readonly setShuffle: SetShuffle;
  readonly setRepeat: SetRepeat;
  readonly transferPlayback: TransferPlayback;
  readonly startPlayback: StartPlayback;
  readonly addToQueue: AddToQueue;
  readonly searchTopItem: SearchTopItem;
  readonly lookupItemSummary: LookupItemSummary;
} {
  const getPlaybackState: GetPlaybackState = async () => {
    state.calls += 1;
    state.recordedLastQuery = `GET /me/player?additional_types=${PLAYBACK_ADDITIONAL_TYPES}`;
    const queuedErr = nextPlaybackError(state, "/me/player");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(buildPlaybackPayload(state.playbackMode, true));
  };

  const getCurrentlyPlaying: GetCurrentlyPlaying = async () => {
    state.calls += 1;
    state.recordedLastQuery = `GET /me/player/currently-playing?additional_types=${PLAYBACK_ADDITIONAL_TYPES}`;
    const queuedErr = nextPlaybackError(state, "/me/player/currently-playing");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(buildPlaybackPayload(state.playbackMode, false));
  };

  const getDevices: GetDevices = async () => {
    state.calls += 1;
    state.recordedLastQuery = "GET /me/player/devices";
    const queuedErr = nextPlaybackError(state, "/me/player/devices");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok({
      devices: state.devicesMode === "empty" ? [] : [FIXTURE_DEVICE_MAC, FIXTURE_DEVICE_PHONE],
    });
  };

  const getQueue: GetQueue = async () => {
    state.calls += 1;
    state.recordedLastQuery = "GET /me/player/queue";
    const queuedErr = nextPlaybackError(state, "/me/player/queue");
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.queueMode === "empty") {
      return ok({ currently_playing: null, queue: [] });
    }
    if (state.queueMode === "episode") {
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
    state.calls += 1;
    state.recordedLastQuery = `GET /me/player/recently-played${buildRecentQueryString(query)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/recently-played");
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.recentMode === "empty") {
      return ok({ items: [] });
    }
    return ok({
      items: [{ played_at: "2026-01-05T08:45:00.000Z", track: FIXTURE_TRACK_1 }],
    });
  };

  const pausePlayback: PausePlayback = async (deviceId) => {
    state.calls += 1;
    state.recordedLastQuery = `PUT ${withDeviceQuery("/me/player/pause", deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/pause");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const skipToNext: SkipToNext = async (deviceId) => {
    state.calls += 1;
    state.recordedLastQuery = `POST ${withDeviceQuery("/me/player/next", deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/next");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const skipToPrevious: SkipToPrevious = async (deviceId) => {
    state.calls += 1;
    state.recordedLastQuery = `POST ${withDeviceQuery("/me/player/previous", deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/previous");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const seekToPosition: SeekToPosition = async (request) => {
    state.calls += 1;
    state.recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/seek?position_ms=${request.positionMs}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/seek");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const setVolume: SetVolume = async (request) => {
    state.calls += 1;
    state.recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/volume?volume_percent=${request.volumePercent}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/volume");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const setShuffle: SetShuffle = async (request) => {
    state.calls += 1;
    state.recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/shuffle?state=${request.state}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/shuffle");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const setRepeat: SetRepeat = async (request) => {
    state.calls += 1;
    state.recordedLastQuery = `PUT ${withDeviceQuery(`/me/player/repeat?state=${request.state}`, request.deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/repeat");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const transferPlayback: TransferPlayback = async (request) => {
    state.calls += 1;
    const payload =
      request.play === undefined
        ? { device_ids: [request.deviceId] }
        : { device_ids: [request.deviceId], play: request.play };
    state.recordedLastQuery = `PUT /me/player ${JSON.stringify(payload)}`;
    const queuedErr = nextPlaybackError(state, "/me/player");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const startPlayback: StartPlayback = async (request) => {
    state.calls += 1;
    const body: Record<string, unknown> = {};
    if (request.contextUri !== undefined) body.context_uri = request.contextUri;
    if (request.uris !== undefined) body.uris = request.uris;
    if (request.offset !== undefined) body.offset = request.offset;
    if (request.positionMs !== undefined) body.position_ms = request.positionMs;
    const base = `PUT ${withDeviceQuery("/me/player/play", request.deviceId)}`;
    state.recordedLastQuery = Object.keys(body).length > 0 ? `${base} ${JSON.stringify(body)}` : base;
    const queuedErr = nextPlaybackError(state, "/me/player/play");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const addToQueue: AddToQueue = async (request) => {
    state.calls += 1;
    const base = `/me/player/queue?uri=${encodeURIComponent(request.uri)}`;
    state.recordedLastQuery = `POST ${withDeviceQuery(base, request.deviceId)}`;
    const queuedErr = nextPlaybackError(state, "/me/player/queue");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const searchTopItem: SearchTopItem = async (_query, type) => {
    state.calls += 1;
    if (state.nextSearchEmpty) {
      state.nextSearchEmpty = false;
      return ok(undefined);
    }
    return ok(FIXTURE_CATALOG[type]);
  };

  const lookupItemSummary: LookupItemSummary = async (type, id) => {
    state.calls += 1;
    if (state.nextLookupFail) {
      state.nextLookupFail = false;
      return err({ exitCode: 3, code: "API_ERROR", message: "Metadata lookup failed" });
    }
    const candidate = FIXTURE_CATALOG[type];
    return ok(candidate.id === id ? candidate : undefined);
  };

  return {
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
    startPlayback,
    addToQueue,
    searchTopItem,
    lookupItemSummary,
  };
}
