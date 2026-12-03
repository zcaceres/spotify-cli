import { type CatalogEntityType, type CatalogError, LIBRARY_MAX_URIS_PER_REQUEST } from "../../catalog/nouns.ts";
import type {
  GetAlbum,
  GetArtist,
  GetAudiobook,
  GetAudioFeatures,
  GetCurrentUser,
  GetEpisode,
  GetRecommendations,
  GetShow,
  GetTopItems,
  GetTrack,
  ListAlbumTracks,
  ListArtistAlbums,
  ListAudiobookChapters,
  ListFollowedArtists,
  ListSavedAlbums,
  ListSavedAudiobooks,
  ListSavedEpisodes,
  ListSavedShows,
  ListSavedTracks,
  ListShowEpisodes,
  LookupCatalogItemSummary,
  RemoveLibraryItems,
  SaveLibraryItems,
  SearchCatalog,
  SearchTopCatalogItem,
} from "../../catalog/ports.ts";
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

/** Scriptable catalog read/search fixture state for {@link SpotifyApiMock}. */
export type CatalogFixtureMode = "default" | "empty" | "malformed";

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

const FIXTURE_CATALOG: Readonly<Record<PlayTargetType, Extract<ItemSummary, { readonly type: PlayTargetType }>>> = {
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
  /** Execute mocked `GET /search` for catalog search. */
  readonly searchCatalog: SearchCatalog;
  /** Execute mocked `GET /tracks/{id}` for catalog track lookup. */
  readonly getTrack: GetTrack;
  /** Execute mocked `GET /albums/{id}` for catalog album lookup. */
  readonly getAlbum: GetAlbum;
  /** Execute mocked `GET /albums/{id}/tracks` for catalog album tracks. */
  readonly listAlbumTracks: ListAlbumTracks;
  /** Execute mocked `GET /artists/{id}` for catalog artist lookup. */
  readonly getArtist: GetArtist;
  /** Execute mocked `GET /artists/{id}/albums` for catalog artist albums. */
  readonly listArtistAlbums: ListArtistAlbums;
  /** Execute mocked `GET /shows/{id}` for catalog show lookup. */
  readonly getShow: GetShow;
  /** Execute mocked `GET /shows/{id}/episodes` for show episodes. */
  readonly listShowEpisodes: ListShowEpisodes;
  /** Execute mocked `GET /episodes/{id}` for catalog episode lookup. */
  readonly getEpisode: GetEpisode;
  /** Execute mocked `GET /audiobooks/{id}` for catalog audiobook lookup. */
  readonly getAudiobook: GetAudiobook;
  /** Execute mocked `GET /audiobooks/{id}/chapters` for audiobook chapters. */
  readonly listAudiobookChapters: ListAudiobookChapters;
  /** Execute mocked `GET /search` returning top catalog item for search-then-act. */
  readonly searchTopCatalogItem: SearchTopCatalogItem;
  /** Execute mocked `GET /me/tracks`. */
  readonly listSavedTracks: ListSavedTracks;
  /** Execute mocked `GET /me/albums`. */
  readonly listSavedAlbums: ListSavedAlbums;
  /** Execute mocked `GET /me/shows`. */
  readonly listSavedShows: ListSavedShows;
  /** Execute mocked `GET /me/episodes`. */
  readonly listSavedEpisodes: ListSavedEpisodes;
  /** Execute mocked `GET /me/audiobooks`. */
  readonly listSavedAudiobooks: ListSavedAudiobooks;
  /** Execute mocked `GET /me/following?type=artist`. */
  readonly listFollowedArtists: ListFollowedArtists;
  /** Execute mocked `PUT /me/library?uris=...` (validates `<= 40` URIs per call, I5). */
  readonly saveLibraryItems: SaveLibraryItems;
  /** Execute mocked `DELETE /me/library?uris=...` (validates `<= 40` URIs per call, I5). */
  readonly removeLibraryItems: RemoveLibraryItems;
  /** Execute mocked best-effort metadata lookup for catalog/library mutation enrichment. */
  readonly lookupCatalogItemSummary: LookupCatalogItemSummary;
  /** Execute mocked `GET /me`. */
  readonly getCurrentUser: GetCurrentUser;
  /** Execute mocked `GET /me/top/{type}`. */
  readonly getTopItems: GetTopItems;
  /** Execute mocked `GET /audio-features/{id}` (`403`/`404` -> `DEPRECATED`). */
  readonly getAudioFeatures: GetAudioFeatures;
  /** Execute mocked `GET /recommendations` (`403`/`404` -> `DEPRECATED`). */
  readonly getRecommendations: GetRecommendations;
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
  /** Switch the mocked catalog fixture mode. */
  readonly setCatalogMode: (mode: CatalogFixtureMode) => void;
  /** Return the last `METHOD <path>` recorded by playback, playlist, or catalog endpoints. */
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
  let catalogMode: CatalogFixtureMode = "default";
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

  const nextCatalogHttpError = (path: string): CatalogError | undefined => {
    const playlistErr = nextPlaylistHttpError(path);
    if (playlistErr === undefined) return undefined;
    return playlistErr;
  };

  const CATALOG_TRACK_DETAIL = {
    id: "4cOdK2wGLETKBW3PvgPWqT",
    uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
    name: "Never Gonna Give You Up",
    artists: [{ name: "Rick Astley" }],
    album: { name: "Whenever You Need Somebody" },
    duration_ms: 213573,
    explicit: false,
    track_number: 1,
    disc_number: 1,
  } as const;

  const CATALOG_ALBUM_DETAIL = {
    id: "4aawyAB9vmqN3uQ7FjRGTy",
    uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
    name: "Whenever You Need Somebody",
    artists: [{ name: "Rick Astley" }],
    album_type: "album",
    release_date: "1987-11-16",
    total_tracks: 10,
  } as const;

  const CATALOG_ALBUM_TRACKS = [
    {
      id: "4cOdK2wGLETKBW3PvgPWqT",
      uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
      name: "Never Gonna Give You Up",
      artists: [{ name: "Rick Astley" }],
      duration_ms: 213573,
      track_number: 1,
      disc_number: 1,
      explicit: false,
    },
    {
      id: "6rqhFgbbKwnb9MLmUQDhG6",
      uri: "spotify:track:6rqhFgbbKwnb9MLmUQDhG6",
      name: "Together Forever",
      artists: [{ name: "Rick Astley" }],
      duration_ms: 205000,
      track_number: 2,
      disc_number: 1,
      explicit: false,
    },
  ] as const;

  const CATALOG_ARTIST_DETAIL = {
    id: "0gxyHStUsqpMadRV0Di1Qt",
    uri: "spotify:artist:0gxyHStUsqpMadRV0Di1Qt",
    name: "Rick Astley",
    genres: ["pop", "synth-pop"],
    followers: { total: 5100000 },
  } as const;

  const CATALOG_ARTIST_ALBUMS = [
    CATALOG_ALBUM_DETAIL,
    {
      id: "2noRn2Aes5aoNVsU6iWThc",
      uri: "spotify:album:2noRn2Aes5aoNVsU6iWThc",
      name: "Together Forever",
      artists: [{ name: "Rick Astley" }],
      album_type: "single",
      release_date: "1988-02-01",
      total_tracks: 2,
    },
  ] as const;

  const CATALOG_SEARCH_PLAYLIST = {
    id: "37i9dQZF1DXcBWIGoYBM5M",
    uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
    name: "Today's Top Hits",
    owner: { display_name: "Spotify" },
    items: { total: 2 },
  } as const;

  const searchCatalog: SearchCatalog = async (input) => {
    calls += 1;
    const queryParts: string[] = [
      `q=${encodeURIComponent(input.query).replace(/%20/g, "+")}`,
      `type=${input.types.join(",")}`,
    ];
    if (input.limit !== undefined) queryParts.push(`limit=${input.limit}`);
    if (input.offset !== undefined) queryParts.push(`offset=${input.offset}`);
    recordedLastQuery = `GET /search?${queryParts.join("&")}`;
    const queuedErr = nextCatalogHttpError("/search");
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    if (nextSearchEmpty) {
      nextSearchEmpty = false;
      const emptyEnvelope: Record<string, unknown> = {};
      for (const searchType of input.types) {
        const key = `${searchType}s`;
        emptyEnvelope[key] = { items: [], total: 0, limit: input.limit ?? 20, offset: input.offset ?? 0 };
      }
      return ok(emptyEnvelope);
    }

    const limit = input.limit ?? 20;
    const offset = input.offset ?? 0;
    const envelope: Record<string, unknown> = {};
    for (const searchType of input.types) {
      if (catalogMode === "empty") {
        envelope[`${searchType}s`] = { items: [], total: 0, limit, offset };
        continue;
      }
      switch (searchType) {
        case "track":
          envelope.tracks = { items: [null, CATALOG_TRACK_DETAIL], total: 1, limit, offset };
          break;
        case "album":
          envelope.albums = { items: [CATALOG_ALBUM_DETAIL], total: 1, limit, offset };
          break;
        case "artist":
          envelope.artists = { items: [CATALOG_ARTIST_DETAIL], total: 1, limit, offset };
          break;
        case "playlist":
          envelope.playlists = { items: [null, CATALOG_SEARCH_PLAYLIST], total: 2, limit, offset };
          break;
        case "show":
          envelope.shows = {
            items: [
              {
                id: "4rOoJ6Egrf8K2IrywzwOMk",
                uri: "spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
                name: "Systems Podcast",
                publisher: "Systems Media",
                total_episodes: 10,
              },
            ],
            total: 1,
            limit,
            offset,
          };
          break;
        case "episode":
          envelope.episodes = {
            items: [{ ...FIXTURE_EPISODE_1, release_date: "2026-01-10" }],
            total: 1,
            limit,
            offset,
          };
          break;
        case "audiobook":
          envelope.audiobooks = {
            items: [
              {
                id: "7iHfbu1YPACw6oZPAFJtqe",
                uri: "spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe",
                name: "Designing Data-Intensive Applications",
                authors: [{ name: "Martin Kleppmann" }],
                total_chapters: 12,
              },
            ],
            total: 1,
            limit,
            offset,
          };
          break;
        default:
          searchType satisfies never;
      }
    }
    return ok(envelope);
  };

  const getTrack: GetTrack = async (id) => {
    calls += 1;
    const path = `/tracks/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_TRACK_DETAIL, id, uri: `spotify:track:${id}` });
  };

  const getAlbum: GetAlbum = async (id) => {
    calls += 1;
    const path = `/albums/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_ALBUM_DETAIL, id, uri: `spotify:album:${id}` });
  };

  const listAlbumTracks: ListAlbumTracks = async (id, pagination) => {
    calls += 1;
    const path = `/albums/${id}/tracks`;
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : CATALOG_ALBUM_TRACKS;
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const getArtist: GetArtist = async (id) => {
    calls += 1;
    const path = `/artists/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_ARTIST_DETAIL, id, uri: `spotify:artist:${id}` });
  };

  const listArtistAlbums: ListArtistAlbums = async (id, options) => {
    calls += 1;
    const path = `/artists/${id}/albums`;
    const queryParts: string[] = [];
    if (options.includeGroups !== undefined && options.includeGroups.length > 0) {
      queryParts.push(`include_groups=${options.includeGroups.join(",")}`);
    }
    if (options.limit !== undefined) queryParts.push(`limit=${options.limit}`);
    if (options.offset !== undefined) queryParts.push(`offset=${options.offset}`);
    recordedLastQuery = `GET ${path}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = options.limit ?? 20;
    const offset = options.offset ?? 0;
    const allAlbums = catalogMode === "empty" ? [] : CATALOG_ARTIST_ALBUMS;
    const filtered =
      options.includeGroups !== undefined && options.includeGroups.length > 0
        ? allAlbums.filter((album) => options.includeGroups?.some((group) => group === album.album_type))
        : allAlbums;
    return ok({ items: filtered.slice(offset, offset + limit), total: filtered.length, limit, offset });
  };

  const CATALOG_SHOW_DETAIL = {
    id: "4rOoJ6Egrf8K2IrywzwOMk",
    uri: "spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
    name: "Systems Podcast",
    publisher: "Systems Media",
    description: "Deep dives into distributed systems",
    total_episodes: 10,
    explicit: false,
  } as const;

  const CATALOG_EPISODE_DETAIL = {
    id: "512ojhOuo1ktJprKbVcKyQ",
    uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
    name: "Episode 1: Distributed Systems",
    show: { name: "Systems Podcast" },
    description: "Consensus protocols explained",
    duration_ms: 1800000,
    release_date: "2026-01-10",
    explicit: false,
  } as const;

  const CATALOG_SHOW_EPISODES = [
    {
      id: "512ojhOuo1ktJprKbVcKyQ",
      uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      name: "Episode 1: Distributed Systems",
      description: "Consensus protocols explained",
      duration_ms: 1800000,
      release_date: "2026-01-10",
      explicit: false,
    },
    {
      id: "6b7c8d9e0f1a2b3c4d5e6f",
      uri: "spotify:episode:6b7c8d9e0f1a2b3c4d5e6f",
      name: "Episode 2: Storage Engines",
      description: "LSM trees and B-trees",
      duration_ms: 2100000,
      release_date: "2026-01-17",
      explicit: false,
    },
  ] as const;

  const CATALOG_AUDIOBOOK_DETAIL = {
    id: "7iHfbu1YPACw6oZPAFJtqe",
    uri: "spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe",
    name: "Designing Data-Intensive Applications",
    authors: [{ name: "Martin Kleppmann" }],
    narrators: [{ name: "Alex Reader" }],
    publisher: "O'Reilly Media",
    description: "Reliable, scalable, and maintainable systems",
    total_chapters: 12,
    explicit: false,
  } as const;

  const CATALOG_AUDIOBOOK_CHAPTERS = [
    {
      id: "0D5wENdkdwbqlrHoaJ9g29",
      uri: "spotify:chapter:0D5wENdkdwbqlrHoaJ9g29",
      name: "Chapter 1: Reliable, Scalable, and Maintainable Applications",
      chapter_number: 1,
      description: "Overview",
      duration_ms: 2700000,
      release_date: "2017-03-16",
      explicit: false,
    },
    {
      id: "1E6xFOelecxrmsIpbK0h30",
      uri: "spotify:chapter:1E6xFOelecxrmsIpbK0h30",
      name: "Chapter 2: Data Models and Query Languages",
      chapter_number: 2,
      description: "Relational vs document models",
      duration_ms: 3000000,
      release_date: "2017-03-16",
      explicit: false,
    },
  ] as const;

  const getShow: GetShow = async (id) => {
    calls += 1;
    const path = `/shows/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_SHOW_DETAIL, id, uri: `spotify:show:${id}` });
  };

  const listShowEpisodes: ListShowEpisodes = async (id, pagination) => {
    calls += 1;
    const path = `/shows/${id}/episodes`;
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : CATALOG_SHOW_EPISODES;
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const getEpisode: GetEpisode = async (id) => {
    calls += 1;
    const path = `/episodes/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_EPISODE_DETAIL, id, uri: `spotify:episode:${id}` });
  };

  const getAudiobook: GetAudiobook = async (id) => {
    calls += 1;
    const path = `/audiobooks/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_AUDIOBOOK_DETAIL, id, uri: `spotify:audiobook:${id}` });
  };

  const listAudiobookChapters: ListAudiobookChapters = async (id, pagination) => {
    calls += 1;
    const path = `/audiobooks/${id}/chapters`;
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : CATALOG_AUDIOBOOK_CHAPTERS;
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const searchTopCatalogItem: SearchTopCatalogItem = async (_query, type: CatalogEntityType) => {
    calls += 1;
    const queuedErr = nextCatalogHttpError("/search");
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") {
      return err({ exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" });
    }
    if (nextSearchEmpty) {
      nextSearchEmpty = false;
      return ok(undefined);
    }
    switch (type) {
      case "track":
        return ok(FIXTURE_CATALOG.track);
      case "album":
        return ok({
          type: "album",
          id: "4aawyAB9vmqN3uQ7FjRGTy",
          name: "Whenever You Need Somebody",
          artist: "Rick Astley",
        });
      case "artist":
        return ok(FIXTURE_CATALOG.artist);
      case "show":
        return ok(FIXTURE_CATALOG.show);
      case "episode":
        return ok(FIXTURE_CATALOG.episode);
      case "audiobook":
        return ok({
          type: "audiobook",
          id: "7iHfbu1YPACw6oZPAFJtqe",
          name: "Designing Data-Intensive Applications",
          authors: "Martin Kleppmann",
        });
      default:
        return type satisfies never;
    }
  };

  const SAVED_TIMESTAMP = "2026-01-05T08:45:00Z";

  const listSavedTracks: ListSavedTracks = async (pagination) => {
    calls += 1;
    const path = "/me/tracks";
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : [{ added_at: SAVED_TIMESTAMP, track: CATALOG_TRACK_DETAIL }];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const listSavedAlbums: ListSavedAlbums = async (pagination) => {
    calls += 1;
    const path = "/me/albums";
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : [{ added_at: SAVED_TIMESTAMP, album: CATALOG_ALBUM_DETAIL }];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const listSavedShows: ListSavedShows = async (pagination) => {
    calls += 1;
    const path = "/me/shows";
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : [{ added_at: SAVED_TIMESTAMP, show: CATALOG_SHOW_DETAIL }];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const listSavedEpisodes: ListSavedEpisodes = async (pagination) => {
    calls += 1;
    const path = "/me/episodes";
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : [{ added_at: SAVED_TIMESTAMP, episode: CATALOG_EPISODE_DETAIL }];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const listSavedAudiobooks: ListSavedAudiobooks = async (pagination) => {
    calls += 1;
    const path = "/me/audiobooks";
    recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const source = catalogMode === "empty" ? [] : [CATALOG_AUDIOBOOK_DETAIL];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const listFollowedArtists: ListFollowedArtists = async (pagination) => {
    calls += 1;
    const path = "/me/following";
    const queryParts = ["type=artist"];
    if (pagination.limit !== undefined) queryParts.push(`limit=${pagination.limit}`);
    if (pagination.after !== undefined) queryParts.push(`after=${pagination.after}`);
    recordedLastQuery = `GET ${path}?${queryParts.join("&")}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    if (catalogMode === "empty") {
      return ok({ artists: { items: [], total: 0, limit, cursors: { after: null } } });
    }
    const items = [CATALOG_ARTIST_DETAIL].slice(0, limit);
    return ok({
      artists: {
        items,
        total: limit === 1 ? 2 : 1,
        limit,
        cursors: { after: limit === 1 ? CATALOG_ARTIST_DETAIL.id : null },
      },
    });
  };

  const saveLibraryItems: SaveLibraryItems = async (uris) => {
    if (uris.length === 0 || uris.length > LIBRARY_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: PUT /me/library accepts 1..40 URIs, got ${uris.length}`);
    }
    calls += 1;
    const entry = `PUT /me/library (${uris.length} uris)`;
    recordedLastQuery = entry;
    recordedQueries.push(entry);
    const queuedErr = nextCatalogHttpError("/me/library");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(undefined);
  };

  const removeLibraryItems: RemoveLibraryItems = async (uris) => {
    if (uris.length === 0 || uris.length > LIBRARY_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: DELETE /me/library accepts 1..40 URIs, got ${uris.length}`);
    }
    calls += 1;
    const entry = `DELETE /me/library (${uris.length} uris)`;
    recordedLastQuery = entry;
    recordedQueries.push(entry);
    const queuedErr = nextCatalogHttpError("/me/library");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(undefined);
  };

  const lookupCatalogItemSummary: LookupCatalogItemSummary = async (type, id) => {
    calls += 1;
    if (nextLookupFail) {
      nextLookupFail = false;
      return err({ exitCode: 3, code: "API_ERROR", message: "Metadata lookup failed" });
    }
    switch (type) {
      case "track":
        return ok(FIXTURE_CATALOG.track.id === id ? FIXTURE_CATALOG.track : undefined);
      case "album":
        return ok(
          id === CATALOG_ALBUM_DETAIL.id
            ? { type: "album", id: CATALOG_ALBUM_DETAIL.id, name: CATALOG_ALBUM_DETAIL.name, artist: "Rick Astley" }
            : undefined,
        );
      case "artist":
        return ok(FIXTURE_CATALOG.artist.id === id ? FIXTURE_CATALOG.artist : undefined);
      case "show":
        return ok(FIXTURE_CATALOG.show.id === id ? FIXTURE_CATALOG.show : undefined);
      case "episode":
        return ok(FIXTURE_CATALOG.episode.id === id ? FIXTURE_CATALOG.episode : undefined);
      case "audiobook":
        return ok(
          id === CATALOG_AUDIOBOOK_DETAIL.id
            ? {
                type: "audiobook",
                id: CATALOG_AUDIOBOOK_DETAIL.id,
                name: CATALOG_AUDIOBOOK_DETAIL.name,
                authors: "Martin Kleppmann",
              }
            : undefined,
        );
      default:
        return type satisfies never;
    }
  };

  const CATALOG_USER_PROFILE = {
    id: "jane_listener",
    uri: "spotify:user:jane_listener",
    display_name: "Jane Listener",
    email: "jane@example.com",
    country: "US",
    product: "premium",
    followers: { total: 42 },
  } as const;

  const CATALOG_AUDIO_FEATURES = {
    id: "4cOdK2wGLETKBW3PvgPWqT",
    uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
    danceability: 0.72,
    energy: 0.94,
    valence: 0.91,
    tempo: 113.3,
    loudness: -11.9,
    key: 1,
    mode: 1,
    acousticness: 0.12,
    instrumentalness: 0,
    liveness: 0.15,
    speechiness: 0.04,
    duration_ms: 213573,
    time_signature: 4,
  } as const;

  const getCurrentUser: GetCurrentUser = async () => {
    calls += 1;
    const path = "/me";
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok(CATALOG_USER_PROFILE);
  };

  const getTopItems: GetTopItems = async (input) => {
    calls += 1;
    const path = `/me/top/${input.type}`;
    const queryParts: string[] = [];
    if (input.timeRange !== undefined) queryParts.push(`time_range=${input.timeRange}`);
    if (input.limit !== undefined) queryParts.push(`limit=${input.limit}`);
    if (input.offset !== undefined) queryParts.push(`offset=${input.offset}`);
    recordedLastQuery = `GET ${path}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (catalogMode === "malformed") return ok({ broken: true });
    const limit = input.limit ?? 20;
    const offset = input.offset ?? 0;
    if (catalogMode === "empty") {
      return ok({ items: [], total: 0, limit, offset });
    }
    const source = input.type === "tracks" ? [CATALOG_TRACK_DETAIL] : [CATALOG_ARTIST_DETAIL];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const getAudioFeatures: GetAudioFeatures = async (id) => {
    calls += 1;
    const path = `/audio-features/${id}`;
    recordedLastQuery = `GET ${path}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) {
      if (queuedErr.code === "FORBIDDEN" || queuedErr.code === "NOT_FOUND") {
        return err({
          exitCode: 3,
          code: "DEPRECATED",
          message:
            "Audio Features API is restricted. Spotify removed access for most apps in November 2024. See: https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api",
        });
      }
      return err(queuedErr);
    }
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_AUDIO_FEATURES, id, uri: `spotify:track:${id}` });
  };

  const getRecommendations: GetRecommendations = async (input) => {
    calls += 1;
    const path = "/recommendations";
    const queryParts: string[] = [];
    if (input.seedTracks !== undefined) queryParts.push(`seed_tracks=${input.seedTracks.join(",")}`);
    if (input.seedArtists !== undefined) queryParts.push(`seed_artists=${input.seedArtists.join(",")}`);
    if (input.seedGenres !== undefined) queryParts.push(`seed_genres=${input.seedGenres.join(",")}`);
    if (input.limit !== undefined) queryParts.push(`limit=${input.limit}`);
    recordedLastQuery = `GET ${path}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    const queuedErr = nextCatalogHttpError(path);
    if (queuedErr !== undefined) {
      if (queuedErr.code === "FORBIDDEN" || queuedErr.code === "NOT_FOUND") {
        return err({
          exitCode: 3,
          code: "DEPRECATED",
          message:
            "Recommendations API is no longer available. Spotify removed access in November 2024. See: https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api",
        });
      }
      return err(queuedErr);
    }
    if (catalogMode === "malformed") return ok({ broken: true });
    return ok({ tracks: catalogMode === "empty" ? [] : [CATALOG_TRACK_DETAIL] });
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
    searchCatalog,
    getTrack,
    getAlbum,
    listAlbumTracks,
    getArtist,
    listArtistAlbums,
    getShow,
    listShowEpisodes,
    getEpisode,
    getAudiobook,
    listAudiobookChapters,
    searchTopCatalogItem,
    listSavedTracks,
    listSavedAlbums,
    listSavedShows,
    listSavedEpisodes,
    listSavedAudiobooks,
    listFollowedArtists,
    saveLibraryItems,
    removeLibraryItems,
    lookupCatalogItemSummary,
    getCurrentUser,
    getTopItems,
    getAudioFeatures,
    getRecommendations,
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
    setCatalogMode: (mode) => {
      catalogMode = mode;
    },
    lastQuery: () => recordedLastQuery,
    queries: () => [...recordedQueries],
    clearQueries: () => {
      recordedQueries.length = 0;
    },
    callCount: () => calls,
  };
}
