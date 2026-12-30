/**
 * Catalog, Library, User, and Deprecated endpoint mock port implementations for `src/integrations/spotify-api/mock.ts`.
 *
 * @internal
 * @module
 */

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
import { err, ok, type Result } from "../../shared/types.ts";
import { ENTITY_PLURAL_PATH } from "./item-summary.ts";
import {
  CATALOG_ALBUM_DETAIL,
  CATALOG_ALBUM_TRACKS,
  CATALOG_ARTIST_ALBUMS,
  CATALOG_ARTIST_DETAIL,
  CATALOG_AUDIO_FEATURES,
  CATALOG_AUDIOBOOK_CHAPTERS,
  CATALOG_AUDIOBOOK_DETAIL,
  CATALOG_EPISODE_DETAIL,
  CATALOG_SEARCH_PLAYLIST,
  CATALOG_SHOW_DETAIL,
  CATALOG_SHOW_EPISODES,
  CATALOG_TRACK_DETAIL,
  CATALOG_USER_PROFILE,
  FIXTURE_CATALOG,
  FIXTURE_EPISODE_1,
  SAVED_TIMESTAMP,
} from "./mock-fixtures.ts";
import { buildPaginationParams, type MockState, nextHttpApiError } from "./mock-state.ts";
import { AUDIO_FEATURES_DEPRECATED_MSG, RECOMMENDATIONS_DEPRECATED_MSG } from "./real-catalog.ts";

/** @internal */
export function createCatalogMockPorts(state: MockState): {
  readonly searchCatalog: SearchCatalog;
  readonly getTrack: GetTrack;
  readonly getAlbum: GetAlbum;
  readonly listAlbumTracks: ListAlbumTracks;
  readonly getArtist: GetArtist;
  readonly listArtistAlbums: ListArtistAlbums;
  readonly getShow: GetShow;
  readonly listShowEpisodes: ListShowEpisodes;
  readonly getEpisode: GetEpisode;
  readonly getAudiobook: GetAudiobook;
  readonly listAudiobookChapters: ListAudiobookChapters;
  readonly searchTopCatalogItem: SearchTopCatalogItem;
  readonly listSavedTracks: ListSavedTracks;
  readonly listSavedAlbums: ListSavedAlbums;
  readonly listSavedShows: ListSavedShows;
  readonly listSavedEpisodes: ListSavedEpisodes;
  readonly listSavedAudiobooks: ListSavedAudiobooks;
  readonly listFollowedArtists: ListFollowedArtists;
  readonly saveLibraryItems: SaveLibraryItems;
  readonly removeLibraryItems: RemoveLibraryItems;
  readonly lookupCatalogItemSummary: LookupCatalogItemSummary;
  readonly getCurrentUser: GetCurrentUser;
  readonly getTopItems: GetTopItems;
  readonly getAudioFeatures: GetAudioFeatures;
  readonly getRecommendations: GetRecommendations;
} {
  const makeEntityGet =
    (entityType: CatalogEntityType, detail: Record<string, unknown>) =>
    async (id: string): Promise<Result<unknown, CatalogError>> => {
      state.calls += 1;
      const path = `/${ENTITY_PLURAL_PATH[entityType]}/${id}`;
      state.recordedLastQuery = `GET ${path}`;
      const queuedErr = nextHttpApiError(state, path);
      if (queuedErr !== undefined) return err(queuedErr);
      if (state.catalogMode === "malformed") return ok({ broken: true });
      return ok({ ...detail, id, uri: `spotify:${entityType}:${id}` });
    };

  const makePaginatedList =
    (pathFor: (id: string) => string, items: readonly unknown[]) =>
    async (
      id: string,
      pagination: { readonly limit?: number; readonly offset?: number },
    ): Promise<Result<unknown, CatalogError>> => {
      state.calls += 1;
      const path = pathFor(id);
      state.recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
      const queuedErr = nextHttpApiError(state, path);
      if (queuedErr !== undefined) return err(queuedErr);
      if (state.catalogMode === "malformed") return ok({ broken: true });
      const limit = pagination.limit ?? 20;
      const offset = pagination.offset ?? 0;
      const source = state.catalogMode === "empty" ? [] : items;
      return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
    };

  const makeSavedList =
    (path: string, entry: unknown) =>
    async (pagination: {
      readonly limit?: number;
      readonly offset?: number;
    }): Promise<Result<unknown, CatalogError>> => {
      state.calls += 1;
      state.recordedLastQuery = `GET ${path}${buildPaginationParams(pagination)}`;
      const queuedErr = nextHttpApiError(state, path);
      if (queuedErr !== undefined) return err(queuedErr);
      if (state.catalogMode === "malformed") return ok({ broken: true });
      const limit = pagination.limit ?? 20;
      const offset = pagination.offset ?? 0;
      const source = state.catalogMode === "empty" ? [] : [entry];
      return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
    };

  const searchCatalog: SearchCatalog = async (input) => {
    state.calls += 1;
    const queryParts: string[] = [
      `q=${encodeURIComponent(input.query).replace(/%20/g, "+")}`,
      `type=${input.types.join(",")}`,
    ];
    if (input.limit !== undefined) queryParts.push(`limit=${input.limit}`);
    if (input.offset !== undefined) queryParts.push(`offset=${input.offset}`);
    state.recordedLastQuery = `GET /search?${queryParts.join("&")}`;
    const queuedErr = nextHttpApiError(state, "/search");
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.catalogMode === "malformed") return ok({ broken: true });
    if (state.nextSearchEmpty) {
      state.nextSearchEmpty = false;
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
      if (state.catalogMode === "empty") {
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

  const getTrack: GetTrack = makeEntityGet("track", CATALOG_TRACK_DETAIL);
  const getAlbum: GetAlbum = makeEntityGet("album", CATALOG_ALBUM_DETAIL);
  const listAlbumTracks: ListAlbumTracks = makePaginatedList((id) => `/albums/${id}/tracks`, CATALOG_ALBUM_TRACKS);
  const getArtist: GetArtist = makeEntityGet("artist", CATALOG_ARTIST_DETAIL);

  const listArtistAlbums: ListArtistAlbums = async (id, options) => {
    state.calls += 1;
    const path = `/artists/${id}/albums`;
    const queryParts: string[] = [];
    if (options.includeGroups !== undefined && options.includeGroups.length > 0) {
      queryParts.push(`include_groups=${options.includeGroups.join(",")}`);
    }
    if (options.limit !== undefined) queryParts.push(`limit=${options.limit}`);
    if (options.offset !== undefined) queryParts.push(`offset=${options.offset}`);
    state.recordedLastQuery = `GET ${path}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.catalogMode === "malformed") return ok({ broken: true });
    const limit = options.limit ?? 20;
    const offset = options.offset ?? 0;
    const allAlbums = state.catalogMode === "empty" ? [] : CATALOG_ARTIST_ALBUMS;
    const filtered =
      options.includeGroups !== undefined && options.includeGroups.length > 0
        ? allAlbums.filter((album) => options.includeGroups?.some((group) => group === album.album_type))
        : allAlbums;
    return ok({ items: filtered.slice(offset, offset + limit), total: filtered.length, limit, offset });
  };

  const getShow: GetShow = makeEntityGet("show", CATALOG_SHOW_DETAIL);
  const listShowEpisodes: ListShowEpisodes = makePaginatedList((id) => `/shows/${id}/episodes`, CATALOG_SHOW_EPISODES);
  const getEpisode: GetEpisode = makeEntityGet("episode", CATALOG_EPISODE_DETAIL);
  const getAudiobook: GetAudiobook = makeEntityGet("audiobook", CATALOG_AUDIOBOOK_DETAIL);
  const listAudiobookChapters: ListAudiobookChapters = makePaginatedList(
    (id) => `/audiobooks/${id}/chapters`,
    CATALOG_AUDIOBOOK_CHAPTERS,
  );

  const searchTopCatalogItem: SearchTopCatalogItem = async (_query, type: CatalogEntityType) => {
    state.calls += 1;
    const queuedErr = nextHttpApiError(state, "/search");
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.catalogMode === "malformed") {
      return err({ exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" });
    }
    if (state.nextSearchEmpty) {
      state.nextSearchEmpty = false;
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

  const listSavedTracks: ListSavedTracks = makeSavedList("/me/tracks", {
    added_at: SAVED_TIMESTAMP,
    track: CATALOG_TRACK_DETAIL,
  });
  const listSavedAlbums: ListSavedAlbums = makeSavedList("/me/albums", {
    added_at: SAVED_TIMESTAMP,
    album: CATALOG_ALBUM_DETAIL,
  });
  const listSavedShows: ListSavedShows = makeSavedList("/me/shows", {
    added_at: SAVED_TIMESTAMP,
    show: CATALOG_SHOW_DETAIL,
  });
  const listSavedEpisodes: ListSavedEpisodes = makeSavedList("/me/episodes", {
    added_at: SAVED_TIMESTAMP,
    episode: CATALOG_EPISODE_DETAIL,
  });
  const listSavedAudiobooks: ListSavedAudiobooks = makeSavedList("/me/audiobooks", CATALOG_AUDIOBOOK_DETAIL);

  const listFollowedArtists: ListFollowedArtists = async (pagination) => {
    state.calls += 1;
    const path = "/me/following";
    const queryParts = ["type=artist"];
    if (pagination.limit !== undefined) queryParts.push(`limit=${pagination.limit}`);
    if (pagination.after !== undefined) queryParts.push(`after=${pagination.after}`);
    state.recordedLastQuery = `GET ${path}?${queryParts.join("&")}`;
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.catalogMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    if (state.catalogMode === "empty") {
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
    state.calls += 1;
    const entry = `PUT /me/library (${uris.length} uris)`;
    state.recordedLastQuery = entry;
    state.recordedQueries.push(entry);
    const queuedErr = nextHttpApiError(state, "/me/library");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(undefined);
  };

  const removeLibraryItems: RemoveLibraryItems = async (uris) => {
    if (uris.length === 0 || uris.length > LIBRARY_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: DELETE /me/library accepts 1..40 URIs, got ${uris.length}`);
    }
    state.calls += 1;
    const entry = `DELETE /me/library (${uris.length} uris)`;
    state.recordedLastQuery = entry;
    state.recordedQueries.push(entry);
    const queuedErr = nextHttpApiError(state, "/me/library");
    if (queuedErr !== undefined) return err(queuedErr);
    return ok(undefined);
  };

  const lookupCatalogItemSummary: LookupCatalogItemSummary = async (type, id) => {
    state.calls += 1;
    if (state.nextLookupFail) {
      state.nextLookupFail = false;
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

  const getCurrentUser: GetCurrentUser = async () => {
    state.calls += 1;
    const path = "/me";
    state.recordedLastQuery = `GET ${path}`;
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.catalogMode === "malformed") return ok({ broken: true });
    return ok(CATALOG_USER_PROFILE);
  };

  const getTopItems: GetTopItems = async (input) => {
    state.calls += 1;
    const path = `/me/top/${input.type}`;
    const queryParts: string[] = [];
    if (input.timeRange !== undefined) queryParts.push(`time_range=${input.timeRange}`);
    if (input.limit !== undefined) queryParts.push(`limit=${input.limit}`);
    if (input.offset !== undefined) queryParts.push(`offset=${input.offset}`);
    state.recordedLastQuery = `GET ${path}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.catalogMode === "malformed") return ok({ broken: true });
    const limit = input.limit ?? 20;
    const offset = input.offset ?? 0;
    if (state.catalogMode === "empty") {
      return ok({ items: [], total: 0, limit, offset });
    }
    const source = input.type === "tracks" ? [CATALOG_TRACK_DETAIL] : [CATALOG_ARTIST_DETAIL];
    return ok({ items: source.slice(offset, offset + limit), total: source.length, limit, offset });
  };

  const getAudioFeatures: GetAudioFeatures = async (id) => {
    state.calls += 1;
    const path = `/audio-features/${id}`;
    state.recordedLastQuery = `GET ${path}`;
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) {
      if (queuedErr.code === "FORBIDDEN" || queuedErr.code === "NOT_FOUND") {
        return err({
          exitCode: 3,
          code: "DEPRECATED",
          message: AUDIO_FEATURES_DEPRECATED_MSG,
        });
      }
      return err(queuedErr);
    }
    if (state.catalogMode === "malformed") return ok({ broken: true });
    return ok({ ...CATALOG_AUDIO_FEATURES, id, uri: `spotify:track:${id}` });
  };

  const getRecommendations: GetRecommendations = async (input) => {
    state.calls += 1;
    const path = "/recommendations";
    const queryParts: string[] = [];
    if (input.seedTracks !== undefined) queryParts.push(`seed_tracks=${input.seedTracks.join(",")}`);
    if (input.seedArtists !== undefined) queryParts.push(`seed_artists=${input.seedArtists.join(",")}`);
    if (input.seedGenres !== undefined) queryParts.push(`seed_genres=${input.seedGenres.join(",")}`);
    if (input.limit !== undefined) queryParts.push(`limit=${input.limit}`);
    state.recordedLastQuery = `GET ${path}${queryParts.length > 0 ? `?${queryParts.join("&")}` : ""}`;
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) {
      if (queuedErr.code === "FORBIDDEN" || queuedErr.code === "NOT_FOUND") {
        return err({
          exitCode: 3,
          code: "DEPRECATED",
          message: RECOMMENDATIONS_DEPRECATED_MSG,
        });
      }
      return err(queuedErr);
    }
    if (state.catalogMode === "malformed") return ok({ broken: true });
    return ok({ tracks: state.catalogMode === "empty" ? [] : [CATALOG_TRACK_DETAIL] });
  };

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
