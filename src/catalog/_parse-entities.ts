/**
 * Internal single-entity and paginated child-list response parsers for `src/catalog/`.
 *
 * @internal
 * @module
 */

import type { ResolvedMatch } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import {
  apiErrorResult,
  parseCatalogPage,
  RawAlbumSchema,
  RawAlbumTrackSchema,
  RawArtistSchema,
  RawAudiobookSchema,
  RawChapterSchema,
  RawEpisodeSchema,
  RawShowSchema,
  RawTrackSchema,
} from "./_schemas.ts";
import type {
  Album,
  AlbumTrack,
  Artist,
  ArtistAlbum,
  Audiobook,
  CatalogError,
  CatalogPage,
  Chapter,
  Episode,
  Show,
  Track,
} from "./nouns.ts";

/**
 * Validate and normalize a raw Spotify `GET /tracks/{id}` object into {@link Track} (CL-2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link Track} or `API_ERROR`.
 */
export function parseTrack(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Track, CatalogError> {
  const parsed = RawTrackSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid track response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:track:${data.id}`,
    name: data.name,
    artists: data.artists.map((artist) => artist.name),
    album: data.album.name,
    duration_ms: data.duration_ms,
    explicit: data.explicit ?? false,
    ...(data.track_number !== undefined ? { track_number: data.track_number } : {}),
    ...(data.disc_number !== undefined ? { disc_number: data.disc_number } : {}),
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /albums/{id}` object into {@link Album} (CL-3, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link Album} or `API_ERROR`.
 */
export function parseAlbum(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Album, CatalogError> {
  const parsed = RawAlbumSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid album response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:album:${data.id}`,
    name: data.name,
    artists: data.artists.map((artist) => artist.name),
    album_type: data.album_type ?? "album",
    release_date: data.release_date ?? "",
    total_tracks: data.total_tracks ?? 0,
    ...(data.label !== undefined ? { label: data.label } : {}),
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /albums/{id}/tracks` page (CL-3, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link CatalogPage} of {@link AlbumTrack} or `API_ERROR`.
 */
export function parseAlbumTracks(
  raw: unknown,
  searched?: readonly ResolvedMatch[],
): Result<CatalogPage<AlbumTrack>, CatalogError> {
  return parseCatalogPage<AlbumTrack>(raw, {
    errorMessage: "Invalid album tracks response from Spotify",
    searched,
    parseItem: (rawItem, currentCount) => {
      const parsed = RawAlbumTrackSchema.safeParse(rawItem);
      if (!parsed.success) return undefined;
      return {
        id: parsed.data.id,
        uri: parsed.data.uri ?? `spotify:track:${parsed.data.id}`,
        name: parsed.data.name,
        artists: parsed.data.artists.map((artist) => artist.name),
        duration_ms: parsed.data.duration_ms,
        track_number: parsed.data.track_number ?? currentCount + 1,
        disc_number: parsed.data.disc_number ?? 1,
        explicit: parsed.data.explicit ?? false,
      };
    },
  });
}

/**
 * Validate and normalize a raw Spotify `GET /artists/{id}` object into {@link Artist} (CL-4, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link Artist} or `API_ERROR`.
 */
export function parseArtist(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Artist, CatalogError> {
  const parsed = RawArtistSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid artist response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:artist:${data.id}`,
    name: data.name,
    genres: data.genres ?? [],
    followers: data.followers?.total ?? 0,
    ...(data.popularity !== undefined ? { popularity: data.popularity } : {}),
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /artists/{id}/albums` page (CL-4, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link CatalogPage} of {@link ArtistAlbum} or `API_ERROR`.
 */
export function parseArtistAlbums(
  raw: unknown,
  searched?: readonly ResolvedMatch[],
): Result<CatalogPage<ArtistAlbum>, CatalogError> {
  return parseCatalogPage<ArtistAlbum>(raw, {
    errorMessage: "Invalid artist albums response from Spotify",
    searched,
    parseItem: (rawItem) => {
      const parsed = RawAlbumSchema.safeParse(rawItem);
      if (!parsed.success) return undefined;
      return {
        id: parsed.data.id,
        uri: parsed.data.uri ?? `spotify:album:${parsed.data.id}`,
        name: parsed.data.name,
        artists: parsed.data.artists.map((artist) => artist.name),
        album_type: parsed.data.album_type ?? "album",
        release_date: parsed.data.release_date ?? "",
        total_tracks: parsed.data.total_tracks ?? 0,
      };
    },
  });
}

/**
 * Validate and normalize a raw Spotify `GET /shows/{id}` object into {@link Show} (CL-5, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link Show} or `API_ERROR`.
 */
export function parseShow(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Show, CatalogError> {
  const parsed = RawShowSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid show response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:show:${data.id}`,
    name: data.name,
    publisher: data.publisher ?? "unknown",
    description: data.description ?? "",
    total_episodes: data.total_episodes ?? 0,
    explicit: data.explicit ?? false,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /shows/{id}/episodes` page, dropping `null` slots cleanly (CL-5, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link CatalogPage} of {@link Episode} or `API_ERROR`.
 */
export function parseShowEpisodes(
  raw: unknown,
  searched?: readonly ResolvedMatch[],
): Result<CatalogPage<Episode>, CatalogError> {
  return parseCatalogPage<Episode>(raw, {
    errorMessage: "Invalid show episodes response from Spotify",
    skipStubType: "episode",
    searched,
    parseItem: (rawItem) => {
      const parsed = RawEpisodeSchema.safeParse(rawItem);
      if (!parsed.success) return undefined;
      const data = parsed.data;
      return {
        id: data.id,
        uri: data.uri ?? `spotify:episode:${data.id}`,
        name: data.name,
        ...(data.show?.name !== undefined ? { show: data.show.name } : {}),
        description: data.description ?? "",
        duration_ms: data.duration_ms,
        release_date: data.release_date ?? "",
        explicit: data.explicit ?? false,
      };
    },
  });
}

/**
 * Validate and normalize a raw Spotify `GET /episodes/{id}` object into {@link Episode} (CL-6, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link Episode} or `API_ERROR`.
 */
export function parseEpisode(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Episode, CatalogError> {
  const parsed = RawEpisodeSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid episode response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:episode:${data.id}`,
    name: data.name,
    ...(data.show?.name !== undefined ? { show: data.show.name } : {}),
    description: data.description ?? "",
    duration_ms: data.duration_ms,
    release_date: data.release_date ?? "",
    explicit: data.explicit ?? false,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /audiobooks/{id}` object into {@link Audiobook} (CL-7, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link Audiobook} or `API_ERROR`.
 */
export function parseAudiobook(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Audiobook, CatalogError> {
  const parsed = RawAudiobookSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid audiobook response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:audiobook:${data.id}`,
    name: data.name,
    authors: data.authors?.map((author) => author.name) ?? [],
    narrators: data.narrators?.map((narrator) => narrator.name) ?? [],
    publisher: data.publisher ?? "unknown",
    description: data.description ?? "",
    total_chapters: data.total_chapters ?? 0,
    explicit: data.explicit ?? false,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /audiobooks/{id}/chapters` page, dropping `null` slots cleanly (CL-7, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link CatalogPage} of {@link Chapter} or `API_ERROR`.
 */
export function parseAudiobookChapters(
  raw: unknown,
  searched?: readonly ResolvedMatch[],
): Result<CatalogPage<Chapter>, CatalogError> {
  return parseCatalogPage<Chapter>(raw, {
    errorMessage: "Invalid audiobook chapters response from Spotify",
    searched,
    parseItem: (rawItem, currentCount) => {
      const parsed = RawChapterSchema.safeParse(rawItem);
      if (!parsed.success) return undefined;
      const data = parsed.data;
      return {
        id: data.id,
        uri: data.uri ?? `spotify:chapter:${data.id}`,
        name: data.name,
        chapter_number: data.chapter_number ?? currentCount + 1,
        description: data.description ?? "",
        duration_ms: data.duration_ms,
        release_date: data.release_date ?? "",
        explicit: data.explicit ?? false,
      };
    },
  });
}
