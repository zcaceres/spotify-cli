/**
 * Internal Spotify `/search` response parser for `src/catalog/`.
 *
 * @internal
 * @module
 */

import { err, ok, type Result } from "../shared/types.ts";
import {
  apiErrorResult,
  parseCatalogPage,
  RawAlbumSchema,
  RawArtistSchema,
  RawSearchAudiobookSchema,
  RawSearchEnvelopeSchema,
  RawSearchEpisodeSchema,
  RawSearchPlaylistSchema,
  RawSearchShowSchema,
  RawTrackSchema,
} from "./_schemas.ts";
import type {
  CatalogError,
  CatalogPage,
  SearchAlbum,
  SearchArtist,
  SearchAudiobook,
  SearchEpisode,
  SearchPlaylist,
  SearchResults,
  SearchShow,
  SearchTrack,
  SearchType,
} from "./nouns.ts";

const INVALID_SEARCH_MSG = "Invalid search response from Spotify";

/**
 * Validate and normalize a raw Spotify `GET /search` payload into {@link SearchResults},
 * dropping Spotify `null` slots cleanly (CL-1, D5, D13, I2).
 *
 * @param raw - Untrusted JSON body from Spotify `GET /search`.
 * @param query - Original trimmed search query.
 * @param types - Requested search types.
 * @returns Normalized {@link SearchResults} or `API_ERROR`.
 */
export function parseSearchResults(
  raw: unknown,
  query: string,
  types: readonly SearchType[],
): Result<SearchResults, CatalogError> {
  const envelope = RawSearchEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult(INVALID_SEARCH_MSG));
  }

  const data = envelope.data;
  for (const requestedType of types) {
    switch (requestedType) {
      case "track":
        if (data.tracks === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      case "album":
        if (data.albums === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      case "artist":
        if (data.artists === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      case "playlist":
        if (data.playlists === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      case "show":
        if (data.shows === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      case "episode":
        if (data.episodes === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      case "audiobook":
        if (data.audiobooks === undefined) return err(apiErrorResult(INVALID_SEARCH_MSG));
        break;
      default:
        return requestedType satisfies never;
    }
  }

  let tracks: CatalogPage<SearchTrack> | undefined;
  let albums: CatalogPage<SearchAlbum> | undefined;
  let artists: CatalogPage<SearchArtist> | undefined;
  let playlists: CatalogPage<SearchPlaylist> | undefined;
  let shows: CatalogPage<SearchShow> | undefined;
  let episodes: CatalogPage<SearchEpisode> | undefined;
  let audiobooks: CatalogPage<SearchAudiobook> | undefined;

  if (data.tracks !== undefined) {
    const parsed = parseCatalogPage<SearchTrack>(data.tracks, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawTrackSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:track:${item.data.id}`,
          name: item.data.name,
          artists: item.data.artists.map((artist) => artist.name),
          album: item.data.album.name,
          duration_ms: item.data.duration_ms,
        };
      },
    });
    if (!parsed.ok) return parsed;
    tracks = parsed.value;
  }

  if (data.albums !== undefined) {
    const parsed = parseCatalogPage<SearchAlbum>(data.albums, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawAlbumSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:album:${item.data.id}`,
          name: item.data.name,
          artists: item.data.artists.map((artist) => artist.name),
          release_date: item.data.release_date ?? "",
          total_tracks: item.data.total_tracks ?? 0,
        };
      },
    });
    if (!parsed.ok) return parsed;
    albums = parsed.value;
  }

  if (data.artists !== undefined) {
    const parsed = parseCatalogPage<SearchArtist>(data.artists, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawArtistSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:artist:${item.data.id}`,
          name: item.data.name,
          genres: item.data.genres ?? [],
          followers: item.data.followers?.total ?? 0,
        };
      },
    });
    if (!parsed.ok) return parsed;
    artists = parsed.value;
  }

  if (data.playlists !== undefined) {
    const parsed = parseCatalogPage<SearchPlaylist>(data.playlists, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawSearchPlaylistSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:playlist:${item.data.id}`,
          name: item.data.name,
          owner: item.data.owner?.display_name ?? item.data.owner?.id ?? "unknown",
          total: item.data.items?.total ?? item.data.tracks?.total ?? 0,
        };
      },
    });
    if (!parsed.ok) return parsed;
    playlists = parsed.value;
  }

  if (data.shows !== undefined) {
    const parsed = parseCatalogPage<SearchShow>(data.shows, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawSearchShowSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:show:${item.data.id}`,
          name: item.data.name,
          publisher: item.data.publisher ?? "unknown",
          total_episodes: item.data.total_episodes ?? 0,
        };
      },
    });
    if (!parsed.ok) return parsed;
    shows = parsed.value;
  }

  if (data.episodes !== undefined) {
    const parsed = parseCatalogPage<SearchEpisode>(data.episodes, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawSearchEpisodeSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:episode:${item.data.id}`,
          name: item.data.name,
          show: item.data.show?.name ?? "unknown",
          duration_ms: item.data.duration_ms,
          release_date: item.data.release_date ?? "",
        };
      },
    });
    if (!parsed.ok) return parsed;
    episodes = parsed.value;
  }

  if (data.audiobooks !== undefined) {
    const parsed = parseCatalogPage<SearchAudiobook>(data.audiobooks, {
      errorMessage: INVALID_SEARCH_MSG,
      parseItem: (entry) => {
        const item = RawSearchAudiobookSchema.safeParse(entry);
        if (!item.success) return undefined;
        return {
          id: item.data.id,
          uri: item.data.uri ?? `spotify:audiobook:${item.data.id}`,
          name: item.data.name,
          authors: item.data.authors?.map((author) => author.name) ?? [],
          total_chapters: item.data.total_chapters ?? 0,
        };
      },
    });
    if (!parsed.ok) return parsed;
    audiobooks = parsed.value;
  }

  return ok({
    query,
    types,
    ...(tracks !== undefined ? { tracks } : {}),
    ...(albums !== undefined ? { albums } : {}),
    ...(artists !== undefined ? { artists } : {}),
    ...(playlists !== undefined ? { playlists } : {}),
    ...(shows !== undefined ? { shows } : {}),
    ...(episodes !== undefined ? { episodes } : {}),
    ...(audiobooks !== undefined ? { audiobooks } : {}),
  });
}
