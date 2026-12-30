import { spotifyFetch as defaultFetch, type FetchFn } from "../../api/client.js";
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
import { runApiPort, runApiPortResult, runDeprecatedApiPort } from "./error-map.ts";
import { ENTITY_PLURAL_PATH, extractTopSearchSummary, parseItemSummary } from "./item-summary.ts";

/** Deprecation error message returned when Spotify rejects `GET /audio-features/{id}` (D3). */
export const AUDIO_FEATURES_DEPRECATED_MSG =
  "Audio Features API is restricted. Spotify removed access for most apps in November 2024. See: https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api";

/** Deprecation error message returned when Spotify rejects `GET /recommendations` (D3). */
export const RECOMMENDATIONS_DEPRECATED_MSG =
  "Recommendations API is no longer available. Spotify removed access in November 2024. See: https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api";

/** Real Spotify Web API adapter implementing all `src/catalog/` ports over a {@link FetchFn}. */
export type RealSpotifyCatalog = {
  /** `GET /search` */
  readonly searchCatalog: SearchCatalog;
  /** `GET /tracks/{id}` */
  readonly getTrack: GetTrack;
  /** `GET /albums/{id}` */
  readonly getAlbum: GetAlbum;
  /** `GET /albums/{id}/tracks` */
  readonly listAlbumTracks: ListAlbumTracks;
  /** `GET /artists/{id}` */
  readonly getArtist: GetArtist;
  /** `GET /artists/{id}/albums` */
  readonly listArtistAlbums: ListArtistAlbums;
  /** `GET /shows/{id}` */
  readonly getShow: GetShow;
  /** `GET /shows/{id}/episodes` */
  readonly listShowEpisodes: ListShowEpisodes;
  /** `GET /episodes/{id}` */
  readonly getEpisode: GetEpisode;
  /** `GET /audiobooks/{id}` */
  readonly getAudiobook: GetAudiobook;
  /** `GET /audiobooks/{id}/chapters` */
  readonly listAudiobookChapters: ListAudiobookChapters;
  /** `GET /search?type=<entity>&limit=10` returning the top non-null `ItemSummary`. */
  readonly searchTopCatalogItem: SearchTopCatalogItem;
  /** `GET /me/tracks` */
  readonly listSavedTracks: ListSavedTracks;
  /** `GET /me/albums` */
  readonly listSavedAlbums: ListSavedAlbums;
  /** `GET /me/shows` */
  readonly listSavedShows: ListSavedShows;
  /** `GET /me/episodes` */
  readonly listSavedEpisodes: ListSavedEpisodes;
  /** `GET /me/audiobooks` */
  readonly listSavedAudiobooks: ListSavedAudiobooks;
  /** `GET /me/following?type=artist` */
  readonly listFollowedArtists: ListFollowedArtists;
  /** `PUT /me/library?uris=...` */
  readonly saveLibraryItems: SaveLibraryItems;
  /** `DELETE /me/library?uris=...` */
  readonly removeLibraryItems: RemoveLibraryItems;
  /** Single-item metadata lookup for best-effort enrichment. */
  readonly lookupCatalogItemSummary: LookupCatalogItemSummary;
  /** `GET /me` */
  readonly getCurrentUser: GetCurrentUser;
  /** `GET /me/top/{type}` */
  readonly getTopItems: GetTopItems;
  /** `GET /audio-features/{id}` (`403`/`404` -> `DEPRECATED`, D3). */
  readonly getAudioFeatures: GetAudioFeatures;
  /** `GET /recommendations` (`403`/`404` -> `DEPRECATED`, D3). */
  readonly getRecommendations: GetRecommendations;
};

function buildPaginationParams(pagination: {
  readonly limit?: number;
  readonly offset?: number;
}): Record<string, number> | undefined {
  const params: Record<string, number> = {};
  if (pagination.limit !== undefined) params.limit = pagination.limit;
  if (pagination.offset !== undefined) params.offset = pagination.offset;
  return Object.keys(params).length > 0 ? params : undefined;
}

/**
 * Create a {@link RealSpotifyCatalog} adapter backed by a Spotify Web API {@link FetchFn}.
 *
 * @param fetch - Authenticated fetch function (defaults to {@link defaultFetch}).
 * @returns Real Spotify catalog & library port implementations.
 */
export function createRealSpotifyCatalog(fetch: FetchFn = defaultFetch): RealSpotifyCatalog {
  const paginatedGet = (path: string, pagination: { readonly limit?: number; readonly offset?: number }) =>
    runApiPort(() => {
      const params = buildPaginationParams(pagination);
      return fetch(path, params !== undefined ? { params } : undefined);
    });

  const searchCatalog: SearchCatalog = (input) =>
    runApiPort(() => {
      const params: Record<string, string | number> = {
        q: input.query,
        type: input.types.join(","),
      };
      if (input.limit !== undefined) params.limit = input.limit;
      if (input.offset !== undefined) params.offset = input.offset;
      return fetch("/search", { params });
    });

  const getTrack: GetTrack = (id) => runApiPort(() => fetch(`/tracks/${id}`));
  const getAlbum: GetAlbum = (id) => runApiPort(() => fetch(`/albums/${id}`));
  const listAlbumTracks: ListAlbumTracks = (id, pagination) => paginatedGet(`/albums/${id}/tracks`, pagination);
  const getArtist: GetArtist = (id) => runApiPort(() => fetch(`/artists/${id}`));

  const listArtistAlbums: ListArtistAlbums = (id, options) =>
    runApiPort(() => {
      const params: Record<string, string | number> = {};
      if (options.includeGroups !== undefined && options.includeGroups.length > 0) {
        params.include_groups = options.includeGroups.join(",");
      }
      if (options.limit !== undefined) params.limit = options.limit;
      if (options.offset !== undefined) params.offset = options.offset;
      return fetch(`/artists/${id}/albums`, Object.keys(params).length > 0 ? { params } : undefined);
    });

  const getShow: GetShow = (id) => runApiPort(() => fetch(`/shows/${id}`));
  const listShowEpisodes: ListShowEpisodes = (id, pagination) => paginatedGet(`/shows/${id}/episodes`, pagination);
  const getEpisode: GetEpisode = (id) => runApiPort(() => fetch(`/episodes/${id}`));
  const getAudiobook: GetAudiobook = (id) => runApiPort(() => fetch(`/audiobooks/${id}`));
  const listAudiobookChapters: ListAudiobookChapters = (id, pagination) =>
    paginatedGet(`/audiobooks/${id}/chapters`, pagination);

  const searchTopCatalogItem: SearchTopCatalogItem = (query, type) =>
    runApiPortResult(async () => {
      const raw = await fetch("/search", { params: { q: query, type, limit: 10 } });
      return extractTopSearchSummary(type, raw);
    });

  const listSavedTracks: ListSavedTracks = (pagination) => paginatedGet("/me/tracks", pagination);
  const listSavedAlbums: ListSavedAlbums = (pagination) => paginatedGet("/me/albums", pagination);
  const listSavedShows: ListSavedShows = (pagination) => paginatedGet("/me/shows", pagination);
  const listSavedEpisodes: ListSavedEpisodes = (pagination) => paginatedGet("/me/episodes", pagination);
  const listSavedAudiobooks: ListSavedAudiobooks = (pagination) => paginatedGet("/me/audiobooks", pagination);

  const listFollowedArtists: ListFollowedArtists = (pagination) =>
    runApiPort(() => {
      const params: Record<string, string | number> = { type: "artist" };
      if (pagination.limit !== undefined) params.limit = pagination.limit;
      if (pagination.after !== undefined) params.after = pagination.after;
      return fetch("/me/following", { params });
    });

  const saveLibraryItems: SaveLibraryItems = (uris) =>
    runApiPort(async () => {
      await fetch("/me/library", { method: "PUT", params: { uris: uris.join(",") } });
    });

  const removeLibraryItems: RemoveLibraryItems = (uris) =>
    runApiPort(async () => {
      await fetch("/me/library", { method: "DELETE", params: { uris: uris.join(",") } });
    });

  const lookupCatalogItemSummary: LookupCatalogItemSummary = (type, id) =>
    runApiPort(async () => {
      const raw = await fetch(`/${ENTITY_PLURAL_PATH[type]}/${encodeURIComponent(id)}`);
      return parseItemSummary(type, raw);
    });

  const getCurrentUser: GetCurrentUser = () => runApiPort(() => fetch("/me"));

  const getTopItems: GetTopItems = (input) =>
    runApiPort(() => {
      const params: Record<string, string | number> = {};
      if (input.timeRange !== undefined) params.time_range = input.timeRange;
      if (input.limit !== undefined) params.limit = input.limit;
      if (input.offset !== undefined) params.offset = input.offset;
      return fetch(`/me/top/${input.type}`, Object.keys(params).length > 0 ? { params } : undefined);
    });

  const getAudioFeatures: GetAudioFeatures = (id) =>
    runDeprecatedApiPort(AUDIO_FEATURES_DEPRECATED_MSG, () => fetch(`/audio-features/${id}`));

  const getRecommendations: GetRecommendations = (input) =>
    runDeprecatedApiPort(RECOMMENDATIONS_DEPRECATED_MSG, () => {
      const params: Record<string, string | number> = {};
      if (input.seedTracks !== undefined) params.seed_tracks = input.seedTracks.join(",");
      if (input.seedArtists !== undefined) params.seed_artists = input.seedArtists.join(",");
      if (input.seedGenres !== undefined) params.seed_genres = input.seedGenres.join(",");
      if (input.limit !== undefined) params.limit = input.limit;
      return fetch("/recommendations", Object.keys(params).length > 0 ? { params } : undefined);
    });

  return {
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
  };
}
