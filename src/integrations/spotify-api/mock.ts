import { HTTP_TIMEOUT_MS, type HttpError, type RawHttpResponse } from "../../http/nouns.ts";
import type { SendHttpRequest } from "../../http/ports.ts";
import { PLAYBACK_ADDITIONAL_TYPES, type PlayTargetType, type RecentQuery } from "../../playback/nouns.ts";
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
import { classifyPlaybackError } from "../../playback/verbs.ts";
import {
  PLAYLIST_ADDITIONAL_TYPES,
  PLAYLIST_MAX_URIS_PER_REQUEST,
  type PlaylistError,
  type PlaylistPagination,
} from "../../playlists/nouns.ts";
import type {
  AddPlaylistItems,
  CreatePlaylist,
  GetPlaylist,
  ListPlaylistItems,
  ListUserPlaylists,
  LookupPlaylistItemSummary,
  RemovePlaylistItems,
  ReplacePlaylistItems,
  SearchTopPlaylist,
  SearchTopPlaylistItem,
  UpdatePlaylist,
} from "../../playlists/ports.ts";
import type { ItemSummary } from "../../shared/entity.ts";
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

/** Scriptable single-playlist & playlist-items fixture state for {@link SpotifyApiMock}. */
export type PlaylistFixtureMode = "default" | "mixed" | "empty" | "malformed";

/** Scriptable user-playlists list fixture state for {@link SpotifyApiMock}. */
export type PlaylistsListFixtureMode = "default" | "empty" | "malformed";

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

const FIXTURE_CATALOG: Readonly<Record<PlayTargetType, ItemSummary>> = {
  track: {
    type: "track",
    id: "4cOdK2wGLETKBW3PvgPWqT",
    name: "Never Gonna Give You Up",
    artist: "Rick Astley",
    album: "Whenever You Need Somebody",
  },
  episode: {
    type: "episode",
    id: "512ojhOuo1ktJprKbVcKyQ",
    name: "Episode 1: Distributed Systems",
    show: "Systems Podcast",
  },
  album: {
    type: "album",
    id: "4aawyAB9vmqN3uQ7FjRGTy",
    name: "Global Warming",
    artist: "Pitbull",
  },
  playlist: {
    type: "playlist",
    id: "37i9dQZF1DXcBWIGoYBM5M",
    name: "Today's Top Hits",
    owner: "Spotify",
  },
  show: {
    type: "show",
    id: "4rOoJ6Egrf8K2IrywzwOMk",
    name: "Systems Podcast",
    publisher: "Systems Media",
  },
  artist: {
    type: "artist",
    id: "0gxyHStUsqpMadRV0Di1Qt",
    name: "Rick Astley",
  },
};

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
  /** Execute mocked `PUT /me/player/play`. */
  readonly startPlayback: StartPlayback;
  /** Execute mocked `POST /me/player/queue`. */
  readonly addToQueue: AddToQueue;
  /** Execute mocked catalog search for search-then-act. */
  readonly searchTopItem: SearchTopItem;
  /** Execute mocked metadata lookup for best-effort enrichment. */
  readonly lookupItemSummary: LookupItemSummary;
  /** Execute mocked `GET /playlists/{id}?additional_types=track,episode`. */
  readonly getPlaylist: GetPlaylist;
  /** Execute mocked `GET /me/playlists`. */
  readonly listUserPlaylists: ListUserPlaylists;
  /** Execute mocked `GET /playlists/{id}/items?additional_types=track,episode`. */
  readonly listPlaylistItems: ListPlaylistItems;
  /** Execute mocked `GET /search?type=playlist`. */
  readonly searchTopPlaylist: SearchTopPlaylist;
  /** Execute mocked `POST /me/playlists`. */
  readonly createPlaylist: CreatePlaylist;
  /** Execute mocked `PUT /playlists/{id}`. */
  readonly updatePlaylist: UpdatePlaylist;
  /** Execute mocked `POST /playlists/{id}/items` (validates `<= 100` URIs per call, I5). */
  readonly addPlaylistItems: AddPlaylistItems;
  /** Execute mocked `PUT /playlists/{id}/items` (validates `<= 100` URIs per call, I5). */
  readonly replacePlaylistItems: ReplacePlaylistItems;
  /** Execute mocked `DELETE /playlists/{id}/items` (validates `<= 100` URIs per call, I5). */
  readonly removePlaylistItems: RemovePlaylistItems;
  /** Execute mocked `GET /search?type=track|episode` for playlist item resolution. */
  readonly searchTopPlaylistItem: SearchTopPlaylistItem;
  /** Execute mocked best-effort metadata lookup for playlist item enrichment. */
  readonly lookupPlaylistItemSummary: LookupPlaylistItemSummary;
  /** Queue an HTTP status code (with optional `Retry-After` header value) for the next request. */
  readonly queueStatus: (status: number, retryAfter?: string) => void;
  /** Queue a Spotify playback error with status, optional reason, and optional message. */
  readonly queuePlaybackReason: (status: number, reason?: string, message?: string) => void;
  /** Make the next catalog search return 0 matches. */
  readonly queueSearchEmpty: () => void;
  /** Make the next metadata enrichment lookup fail. */
  readonly queueLookupFail: () => void;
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
  /** Switch the mocked single-playlist and playlist-items fixture mode. */
  readonly setPlaylistMode: (mode: PlaylistFixtureMode) => void;
  /** Switch the mocked user-playlists list fixture mode. */
  readonly setPlaylistsListMode: (mode: PlaylistsListFixtureMode) => void;
  /** Return the last `METHOD <path>` recorded by playback or playlist endpoints. */
  readonly lastQuery: () => string;
  /** Return the log of outbound playlist item mutation queries since last clear. */
  readonly queries: () => readonly string[];
  /** Clear the recorded outbound query log. */
  readonly clearQueries: () => void;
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
  let playlistMode: PlaylistFixtureMode = "default";
  let playlistsListMode: PlaylistsListFixtureMode = "default";
  let recordedLastQuery = "none";
  const recordedQueries: string[] = [];
  let addSeq = 0;
  let replaceSeq = 0;
  let removeSeq = 0;
  let nextSearchEmpty = false;
  let nextLookupFail = false;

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

  const startPlayback: StartPlayback = async (request) => {
    calls += 1;
    const body: Record<string, unknown> = {};
    if (request.contextUri !== undefined) body.context_uri = request.contextUri;
    if (request.uris !== undefined) body.uris = request.uris;
    if (request.offset !== undefined) body.offset = request.offset;
    if (request.positionMs !== undefined) body.position_ms = request.positionMs;
    const base = `PUT ${withDeviceQuery("/me/player/play", request.deviceId)}`;
    recordedLastQuery = Object.keys(body).length > 0 ? `${base} ${JSON.stringify(body)}` : base;
    const queuedErr = nextPlaybackError("/me/player/play");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const addToQueue: AddToQueue = async (request) => {
    calls += 1;
    const base = `/me/player/queue?uri=${encodeURIComponent(request.uri)}`;
    recordedLastQuery = `POST ${withDeviceQuery(base, request.deviceId)}`;
    const queuedErr = nextPlaybackError("/me/player/queue");
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const searchTopItem: SearchTopItem = async (_query, type) => {
    calls += 1;
    if (nextSearchEmpty) {
      nextSearchEmpty = false;
      return ok(undefined);
    }
    return ok(FIXTURE_CATALOG[type]);
  };

  const lookupItemSummary: LookupItemSummary = async (type, id) => {
    calls += 1;
    if (nextLookupFail) {
      nextLookupFail = false;
      return err({ exitCode: 3, code: "API_ERROR", message: "Metadata lookup failed" });
    }
    const candidate = FIXTURE_CATALOG[type];
    return ok(candidate.id === id ? candidate : undefined);
  };

  const nextPlaylistHttpError = (path: string): PlaylistError | undefined => {
    const next = queue.shift();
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
  };

  const buildPaginationParams = (pagination: PlaylistPagination, initial?: Record<string, string>): string => {
    const params = new URLSearchParams(initial);
    if (pagination.limit !== undefined) params.set("limit", String(pagination.limit));
    if (pagination.offset !== undefined) params.set("offset", String(pagination.offset));
    const qs = params.toString();
    return qs.length > 0 ? `?${qs}` : "";
  };

  const getPlaylist: GetPlaylist = async (id) => {
    calls += 1;
    const basePath = `/playlists/${id}`;
    recordedLastQuery = `GET ${basePath}?additional_types=${PLAYLIST_ADDITIONAL_TYPES}`;
    const queuedErr = nextPlaylistHttpError(basePath);
    if (queuedErr !== undefined) return err(queuedErr);
    if (playlistMode === "malformed") return ok({ broken: true });
    return ok({
      id,
      uri: `spotify:playlist:${id}`,
      name: "Today's Top Hits",
      description: "Top hits right now",
      owner: { id: "spotify", display_name: "Spotify" },
      public: true,
      collaborative: false,
      followers: { total: 1200000 },
      items: { total: playlistMode === "empty" ? 0 : playlistMode === "mixed" ? 4 : 2 },
      snapshot_id: "snap_pl_1",
    });
  };

  const listUserPlaylists: ListUserPlaylists = async (pagination) => {
    calls += 1;
    const qs = buildPaginationParams(pagination);
    recordedLastQuery = `GET /me/playlists${qs}`;
    const queuedErr = nextPlaylistHttpError("/me/playlists");
    if (queuedErr !== undefined) return err(queuedErr);
    if (playlistsListMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    if (playlistsListMode === "empty") {
      return ok({ items: [], total: 0, limit, offset });
    }
    const all = [
      {
        id: "37i9dQZF1DXcBWIGoYBM5M",
        uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
        name: "Today's Top Hits",
        description: "Top hits right now",
        owner: { id: "spotify", display_name: "Spotify" },
        public: true,
        collaborative: false,
        items: { total: 2 },
        snapshot_id: "snap_pl_1",
      },
      {
        id: "2xK9mN4pQ8rS1tV5wX7yZ0",
        uri: "spotify:playlist:2xK9mN4pQ8rS1tV5wX7yZ0",
        name: "Weekend Mix",
        description: "",
        owner: { id: "alice", display_name: "Alice" },
        public: false,
        collaborative: true,
        items: { total: 12 },
        snapshot_id: "snap_pl_2",
      },
    ];
    return ok({ items: all.slice(offset, offset + limit), total: all.length, limit, offset });
  };

  const listPlaylistItems: ListPlaylistItems = async (id, pagination) => {
    calls += 1;
    const basePath = `/playlists/${id}/items`;
    const extraParts = [`additional_types=${PLAYLIST_ADDITIONAL_TYPES}`];
    if (pagination.limit !== undefined) extraParts.push(`limit=${pagination.limit}`);
    if (pagination.offset !== undefined) extraParts.push(`offset=${pagination.offset}`);
    recordedLastQuery = `GET ${basePath}?${extraParts.join("&")}`;
    const queuedErr = nextPlaylistHttpError(`/playlists/${id}`);
    if (queuedErr !== undefined) return err(queuedErr);
    if (playlistMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 100;
    const offset = pagination.offset ?? 0;
    if (playlistMode === "empty") {
      return ok({ items: [], total: 0, limit, offset });
    }
    const all =
      playlistMode === "mixed"
        ? [
            { added_at: "2026-03-14T18:03:21Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_TRACK_1 },
            { added_at: "2026-03-15T10:00:00Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_EPISODE_1 },
            { added_at: "2026-03-10T09:00:00Z", added_by: { id: "alice" }, is_local: false, item: null },
            {
              added_at: "2026-03-11T12:00:00Z",
              added_by: { id: "alice" },
              is_local: true,
              item: {
                type: "track",
                id: null,
                uri: "spotify:local:Local+Band:Demos:Demo+Recording:180",
                name: "Demo Recording",
                artists: [{ name: "Local Band" }],
                album: { name: "Demos" },
                duration_ms: 180000,
              },
            },
          ]
        : [
            { added_at: "2026-03-14T18:03:21Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_TRACK_1 },
            { added_at: "2026-03-14T18:05:00Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_TRACK_2 },
          ];
    return ok({ items: all.slice(offset, offset + limit), total: all.length, limit, offset });
  };

  const searchTopPlaylist: SearchTopPlaylist = async (_query) => {
    calls += 1;
    if (nextSearchEmpty) {
      nextSearchEmpty = false;
      return ok(undefined);
    }
    const playlist = FIXTURE_CATALOG.playlist;
    return ok(playlist.type === "playlist" ? playlist : undefined);
  };

  const createPlaylist: CreatePlaylist = async (req) => {
    calls += 1;
    const body: Record<string, unknown> = { name: req.name };
    if (req.description !== undefined) body.description = req.description;
    if (req.public !== undefined) body.public = req.public;
    if (req.collaborative !== undefined) body.collaborative = req.collaborative;
    recordedLastQuery = `POST /me/playlists ${JSON.stringify(body)}`;
    const queuedErr = nextPlaylistHttpError("/me/playlists");
    if (queuedErr !== undefined) return err(queuedErr);
    if (playlistMode === "malformed") return ok({ broken: true });
    return ok({
      id: "pl_created_1",
      uri: "spotify:playlist:pl_created_1",
      name: req.name,
      description: req.description ?? "",
      owner: { id: "alice", display_name: "Alice" },
      public: req.public ?? true,
      collaborative: req.collaborative ?? false,
      followers: { total: 0 },
      items: { total: 0 },
      snapshot_id: "snap_created_1",
    });
  };

  const updatePlaylist: UpdatePlaylist = async (req) => {
    calls += 1;
    const path = `/playlists/${req.id}`;
    const body: Record<string, unknown> = {};
    if (req.name !== undefined) body.name = req.name;
    if (req.description !== undefined) body.description = req.description;
    if (req.public !== undefined) body.public = req.public;
    if (req.collaborative !== undefined) body.collaborative = req.collaborative;
    recordedLastQuery = `PUT ${path} ${JSON.stringify(body)}`;
    const queuedErr = nextPlaylistHttpError(path);
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const addPlaylistItems: AddPlaylistItems = async (id, uris, position) => {
    if (uris.length > PLAYLIST_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: POST /playlists/${id}/items received ${uris.length} URIs (max 100)`);
    }
    calls += 1;
    const path = `/playlists/${id}/items`;
    const posPart = position !== undefined ? `, position=${position}` : "";
    const entry = `POST ${path} (${uris.length} uris${posPart})`;
    recordedLastQuery = entry;
    recordedQueries.push(entry);
    const queuedErr = nextPlaylistHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    addSeq += 1;
    return ok({ snapshot_id: `snap_add_${addSeq}` });
  };

  const replacePlaylistItems: ReplacePlaylistItems = async (id, uris) => {
    if (uris.length > PLAYLIST_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: PUT /playlists/${id}/items received ${uris.length} URIs (max 100)`);
    }
    calls += 1;
    const path = `/playlists/${id}/items`;
    const entry = `PUT ${path} (${uris.length} uris)`;
    recordedLastQuery = entry;
    recordedQueries.push(entry);
    const queuedErr = nextPlaylistHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    replaceSeq += 1;
    return ok({ snapshot_id: `snap_replace_${replaceSeq}` });
  };

  const removePlaylistItems: RemovePlaylistItems = async (id, uris) => {
    if (uris.length > PLAYLIST_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: DELETE /playlists/${id}/items received ${uris.length} URIs (max 100)`);
    }
    calls += 1;
    const path = `/playlists/${id}/items`;
    const entry = `DELETE ${path} (${uris.length} uris)`;
    recordedLastQuery = entry;
    recordedQueries.push(entry);
    const queuedErr = nextPlaylistHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    removeSeq += 1;
    return ok({ snapshot_id: `snap_remove_${removeSeq}` });
  };

  const searchTopPlaylistItem: SearchTopPlaylistItem = async (_query, type) => {
    calls += 1;
    if (nextSearchEmpty) {
      nextSearchEmpty = false;
      return ok(undefined);
    }
    return ok(FIXTURE_CATALOG[type]);
  };

  const lookupPlaylistItemSummary: LookupPlaylistItemSummary = async (type, id) => {
    calls += 1;
    if (nextLookupFail) {
      nextLookupFail = false;
      return err({ exitCode: 3, code: "API_ERROR", message: "Metadata lookup failed" });
    }
    const candidate = FIXTURE_CATALOG[type];
    return ok(candidate.id === id ? candidate : undefined);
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
    startPlayback,
    addToQueue,
    searchTopItem,
    lookupItemSummary,
    getPlaylist,
    listUserPlaylists,
    listPlaylistItems,
    searchTopPlaylist,
    createPlaylist,
    updatePlaylist,
    addPlaylistItems,
    replacePlaylistItems,
    removePlaylistItems,
    searchTopPlaylistItem,
    lookupPlaylistItemSummary,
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
    queueSearchEmpty: () => {
      nextSearchEmpty = true;
    },
    queueLookupFail: () => {
      nextLookupFail = true;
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
    setPlaylistMode: (mode) => {
      playlistMode = mode;
    },
    setPlaylistsListMode: (mode) => {
      playlistsListMode = mode;
    },
    lastQuery: () => recordedLastQuery,
    queries: () => [...recordedQueries],
    clearQueries: () => {
      recordedQueries.length = 0;
    },
    callCount: () => calls,
  };
}
