/**
 * Shared mutable mock state and error/query helpers for `src/integrations/spotify-api/mock.ts`.
 *
 * @internal
 * @module
 */

import type { PlaybackError } from "../../playback/nouns.ts";
import { classifyPlaybackError } from "../../playback/verbs.ts";
import type { PlaylistError, PlaylistPagination } from "../../playlists/nouns.ts";
import type {
  CatalogFixtureMode,
  DevicesFixtureMode,
  PlaybackFixtureMode,
  PlaylistFixtureMode,
  PlaylistsListFixtureMode,
  QueueFixtureMode,
  RecentFixtureMode,
} from "./mock.ts";

/** @internal */
export type QueuedOutcome =
  | { readonly kind: "status"; readonly status: number; readonly retryAfter?: string }
  | { readonly kind: "timeout" }
  | { readonly kind: "network" };

/** @internal */
export type QueuedPlaybackError = {
  readonly status: number;
  readonly reason?: string;
  readonly message?: string;
};

/** @internal */
export type MockState = {
  readonly queue: QueuedOutcome[];
  readonly playbackErrors: QueuedPlaybackError[];
  calls: number;
  playbackMode: PlaybackFixtureMode;
  devicesMode: DevicesFixtureMode;
  queueMode: QueueFixtureMode;
  recentMode: RecentFixtureMode;
  playlistMode: PlaylistFixtureMode;
  playlistsListMode: PlaylistsListFixtureMode;
  catalogMode: CatalogFixtureMode;
  recordedLastQuery: string;
  readonly recordedQueries: string[];
  addSeq: number;
  replaceSeq: number;
  removeSeq: number;
  nextSearchEmpty: boolean;
  nextLookupFail: boolean;
};

/** @internal */
export function createMockState(): MockState {
  return {
    queue: [],
    playbackErrors: [],
    calls: 0,
    playbackMode: "track",
    devicesMode: "default",
    queueMode: "default",
    recentMode: "default",
    playlistMode: "default",
    playlistsListMode: "default",
    catalogMode: "default",
    recordedLastQuery: "none",
    recordedQueries: [],
    addSeq: 0,
    replaceSeq: 0,
    removeSeq: 0,
    nextSearchEmpty: false,
    nextLookupFail: false,
  };
}

/** @internal */
export function nextPlaybackError(state: MockState, path: string): PlaybackError | undefined {
  const queued = state.playbackErrors.shift();
  if (queued === undefined) return undefined;
  const body = {
    error: {
      status: queued.status,
      ...(queued.reason !== undefined ? { reason: queued.reason } : {}),
      ...(queued.message !== undefined ? { message: queued.message } : {}),
    },
  };
  return classifyPlaybackError(queued.status, body, path);
}

/** @internal */
export function nextHttpApiError(state: MockState, path: string): PlaylistError | undefined {
  const next = state.queue.shift();
  if (next === undefined) return undefined;
  if (next.kind === "status" && next.status >= 400) {
    const code =
      next.status === 404
        ? "NOT_FOUND"
        : next.status === 403
          ? "FORBIDDEN"
          : next.status === 429
            ? "RATE_LIMITED"
            : "API_ERROR";
    return { exitCode: 3, code, message: `Spotify API error (${next.status}) on ${path}` };
  }
  if (next.kind === "timeout") {
    return { exitCode: 4, code: "NETWORK_ERROR", message: `Spotify API timeout on ${path}` };
  }
  if (next.kind === "network") {
    return { exitCode: 4, code: "NETWORK_ERROR", message: `Spotify API network error on ${path}` };
  }
  return undefined;
}

/** @internal */
export function withDeviceQuery(base: string, deviceId?: string): string {
  if (deviceId === undefined) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}device_id=${encodeURIComponent(deviceId)}`;
}

/** @internal */
export function buildPaginationParams(pagination: PlaylistPagination, initial?: Record<string, string>): string {
  const params = new URLSearchParams(initial);
  if (pagination.limit !== undefined) params.set("limit", String(pagination.limit));
  if (pagination.offset !== undefined) params.set("offset", String(pagination.offset));
  const qs = params.toString();
  return qs.length > 0 ? `?${qs}` : "";
}
