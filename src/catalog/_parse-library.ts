/**
 * Internal saved-library and followed-artists response parsers for `src/catalog/`.
 *
 * @internal
 * @module
 */

import { err, ok, type Result } from "../shared/types.ts";
import { parseAlbum, parseArtist, parseAudiobook, parseEpisode, parseShow, parseTrack } from "./_parse-entities.ts";
import {
  apiErrorResult,
  isUnavailableEntityStub,
  parseCatalogPage,
  RawFollowedArtistsEnvelopeSchema,
  RawPageEnvelopeSchema,
  RawSavedWrapperSchema,
} from "./_schemas.ts";
import type {
  Album,
  Artist,
  Audiobook,
  CatalogError,
  CatalogPage,
  Episode,
  FollowedArtistsPage,
  SavedItem,
  Show,
  Track,
} from "./nouns.ts";

function parseSavedWrappedPage<T>(
  raw: unknown,
  field: "track" | "album" | "show" | "episode",
  errorMessage: string,
  parseEntity: (entityRaw: unknown) => Result<T, CatalogError>,
): Result<CatalogPage<SavedItem<T>>, CatalogError> {
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult(errorMessage));
  }
  const items: SavedItem<T>[] = [];
  for (const rawEntry of envelope.data.items) {
    if (rawEntry === null || rawEntry === undefined) continue;
    const wrapper = RawSavedWrapperSchema.safeParse(rawEntry);
    if (!wrapper.success) {
      return err(apiErrorResult(errorMessage));
    }
    const entityRaw = wrapper.data[field];
    if (entityRaw === undefined) {
      return err(apiErrorResult(errorMessage));
    }
    if (entityRaw === null || isUnavailableEntityStub(entityRaw, field)) continue;
    const parsedEntity = parseEntity(entityRaw);
    if (!parsedEntity.ok) {
      return err(apiErrorResult(errorMessage));
    }
    items.push({
      ...(wrapper.data.added_at !== undefined ? { added_at: wrapper.data.added_at } : {}),
      item: parsedEntity.value,
    });
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
  });
}

/**
 * Validate and normalize a raw Spotify `GET /me/tracks` page (CL-8, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link CatalogPage} of saved tracks or `API_ERROR`.
 */
export function parseSavedTracks(raw: unknown): Result<CatalogPage<SavedItem<Track>>, CatalogError> {
  return parseSavedWrappedPage(raw, "track", "Invalid saved tracks response from Spotify", (entity) =>
    parseTrack(entity),
  );
}

/**
 * Validate and normalize a raw Spotify `GET /me/albums` page (CL-8, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link CatalogPage} of saved albums or `API_ERROR`.
 */
export function parseSavedAlbums(raw: unknown): Result<CatalogPage<SavedItem<Album>>, CatalogError> {
  return parseSavedWrappedPage(raw, "album", "Invalid saved albums response from Spotify", (entity) =>
    parseAlbum(entity),
  );
}

/**
 * Validate and normalize a raw Spotify `GET /me/shows` page (CL-8, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link CatalogPage} of saved shows or `API_ERROR`.
 */
export function parseSavedShows(raw: unknown): Result<CatalogPage<SavedItem<Show>>, CatalogError> {
  return parseSavedWrappedPage(raw, "show", "Invalid saved shows response from Spotify", (entity) => parseShow(entity));
}

/**
 * Validate and normalize a raw Spotify `GET /me/episodes` page (CL-8, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link CatalogPage} of saved episodes or `API_ERROR`.
 */
export function parseSavedEpisodes(raw: unknown): Result<CatalogPage<SavedItem<Episode>>, CatalogError> {
  return parseSavedWrappedPage(raw, "episode", "Invalid saved episodes response from Spotify", (entity) =>
    parseEpisode(entity),
  );
}

/**
 * Validate and normalize a raw Spotify `GET /me/audiobooks` page (CL-8, D2, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link CatalogPage} of saved audiobooks or `API_ERROR`.
 */
export function parseSavedAudiobooks(raw: unknown): Result<CatalogPage<SavedItem<Audiobook>>, CatalogError> {
  return parseCatalogPage<SavedItem<Audiobook>>(raw, {
    errorMessage: "Invalid saved audiobooks response from Spotify",
    skipStubType: "audiobook",
    parseItem: (rawEntry) => {
      const parsed = parseAudiobook(rawEntry);
      return parsed.ok ? { item: parsed.value } : undefined;
    },
  });
}

/**
 * Validate and normalize a raw Spotify `GET /me/following?type=artist` cursor page (CL-8, D5, D6, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link FollowedArtistsPage} or `API_ERROR`.
 */
export function parseFollowedArtists(raw: unknown): Result<FollowedArtistsPage, CatalogError> {
  const envelope = RawFollowedArtistsEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid followed artists response from Spotify"));
  }
  const artistsBucket = envelope.data.artists;
  const items: Artist[] = [];
  for (const rawArtist of artistsBucket.items) {
    if (rawArtist === null || rawArtist === undefined) continue;
    const parsed = parseArtist(rawArtist);
    if (!parsed.ok) {
      return err(apiErrorResult("Invalid followed artists response from Spotify"));
    }
    items.push(parsed.value);
  }
  const after = artistsBucket.cursors?.after ?? undefined;
  return ok({
    items,
    total: artistsBucket.total,
    limit: artistsBucket.limit,
    ...(after !== undefined && after.length > 0 ? { after } : {}),
  });
}
