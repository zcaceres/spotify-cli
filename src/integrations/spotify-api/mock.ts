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
import { err, ok, type Result } from "../../shared/types.ts";
import { createCatalogMockPorts } from "./mock-catalog.ts";
import { createPlaybackMockPorts } from "./mock-playback.ts";
import { createPlaylistMockPorts } from "./mock-playlists.ts";
import { createMockState } from "./mock-state.ts";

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

/**
 * Create an in-memory {@link SpotifyApiMock}.
 *
 * @returns Fresh {@link SpotifyApiMock}.
 */
export function createSpotifyApiMock(): SpotifyApiMock {
  const state = createMockState();

  const request: SendHttpRequest = async (accessToken, path): Promise<Result<RawHttpResponse, HttpError>> => {
    if (!accessToken || !path.startsWith("/")) {
      throw new Error(`Contract mismatch: invalid Spotify API request (path="${path}")`);
    }
    state.calls += 1;

    const next = state.queue.shift();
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

  return {
    request,
    ...createPlaybackMockPorts(state),
    ...createPlaylistMockPorts(state),
    ...createCatalogMockPorts(state),
    queueStatus: (status, retryAfter) => {
      state.queue.push(retryAfter === undefined ? { kind: "status", status } : { kind: "status", status, retryAfter });
    },
    queuePlaybackReason: (status, reason, message) => {
      state.playbackErrors.push({
        status,
        ...(reason !== undefined ? { reason } : {}),
        ...(message !== undefined ? { message } : {}),
      });
    },
    queueSearchEmpty: () => {
      state.nextSearchEmpty = true;
    },
    queueLookupFail: () => {
      state.nextLookupFail = true;
    },
    queueTimeout: () => {
      state.queue.push({ kind: "timeout" });
    },
    queueNetworkError: () => {
      state.queue.push({ kind: "network" });
    },
    setPlaybackMode: (mode) => {
      state.playbackMode = mode;
    },
    setDevicesMode: (mode) => {
      state.devicesMode = mode;
    },
    setQueueMode: (mode) => {
      state.queueMode = mode;
    },
    setRecentMode: (mode) => {
      state.recentMode = mode;
    },
    setPlaylistMode: (mode) => {
      state.playlistMode = mode;
    },
    setPlaylistsListMode: (mode) => {
      state.playlistsListMode = mode;
    },
    setCatalogMode: (mode) => {
      state.catalogMode = mode;
    },
    lastQuery: () => state.recordedLastQuery,
    queries: () => [...state.recordedQueries],
    clearQueries: () => {
      state.recordedQueries.length = 0;
    },
    callCount: () => state.calls,
  };
}
