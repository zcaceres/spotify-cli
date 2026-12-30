/**
 * Internal raw Spotify Web API Zod schemas and shared page-parsing helpers for `src/catalog/`.
 *
 * @internal
 * @module
 */

import { z } from "zod";
import type { ResolvedMatch } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import type { CatalogError, CatalogPage } from "./nouns.ts";

/** @internal */
export const ArtistRefSchema = z.object({
  name: z.string(),
});

/** @internal */
export const RawTrackSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  artists: z.array(ArtistRefSchema),
  album: z.object({ name: z.string() }),
  duration_ms: z.number(),
  explicit: z.boolean().optional(),
  track_number: z.number().optional(),
  disc_number: z.number().optional(),
});

/** @internal */
export const RawAlbumSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  artists: z.array(ArtistRefSchema),
  album_type: z.string().optional(),
  release_date: z.string().optional(),
  total_tracks: z.number().optional(),
  label: z.string().optional(),
});

/** @internal */
export const RawAlbumTrackSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  artists: z.array(ArtistRefSchema),
  duration_ms: z.number(),
  track_number: z.number().optional(),
  disc_number: z.number().optional(),
  explicit: z.boolean().optional(),
});

/** @internal */
export const RawArtistSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  genres: z.array(z.string()).optional(),
  followers: z.object({ total: z.number() }).optional(),
  popularity: z.number().optional(),
});

/** @internal */
export const RawSearchPlaylistSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  owner: z
    .object({
      display_name: z.string().nullable().optional(),
      id: z.string().optional(),
    })
    .optional(),
  items: z.object({ total: z.number() }).optional(),
  tracks: z.object({ total: z.number() }).optional(),
});

/** @internal */
export const RawSearchShowSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  publisher: z.string().optional(),
  total_episodes: z.number().optional(),
});

/** @internal */
export const RawSearchEpisodeSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
  duration_ms: z.number(),
  release_date: z.string().optional(),
});

/** @internal */
export const RawSearchAudiobookSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  authors: z.array(z.object({ name: z.string() })).optional(),
  total_chapters: z.number().optional(),
});

/** @internal */
export const RawShowSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  publisher: z.string().optional(),
  description: z.string().nullable().optional(),
  total_episodes: z.number().optional(),
  explicit: z.boolean().optional(),
});

/** @internal */
export const RawEpisodeSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
  description: z.string().nullable().optional(),
  duration_ms: z.number(),
  release_date: z.string().optional(),
  explicit: z.boolean().optional(),
});

/** @internal */
export const RawAudiobookSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  authors: z.array(z.object({ name: z.string() })).optional(),
  narrators: z.array(z.object({ name: z.string() })).optional(),
  publisher: z.string().optional(),
  description: z.string().nullable().optional(),
  total_chapters: z.number().optional(),
  explicit: z.boolean().optional(),
});

/** @internal */
export const RawChapterSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  chapter_number: z.number().optional(),
  description: z.string().nullable().optional(),
  duration_ms: z.number(),
  release_date: z.string().optional(),
  explicit: z.boolean().optional(),
});

/** @internal */
export const RawSavedWrapperSchema = z.object({
  added_at: z.string().optional(),
  track: z.unknown().optional(),
  album: z.unknown().optional(),
  show: z.unknown().optional(),
  episode: z.unknown().optional(),
});

const RawUnavailableEntityStubSchema = z.object({
  id: z.null(),
  uri: z.null(),
  name: z.null(),
  type: z.string(),
});

/** @internal */
export function isUnavailableEntityStub(raw: unknown, expectedType: string): boolean {
  const parsed = RawUnavailableEntityStubSchema.safeParse(raw);
  return parsed.success && parsed.data.type === expectedType;
}

/** @internal */
export const RawFollowedArtistsEnvelopeSchema = z.object({
  artists: z.object({
    items: z.array(z.unknown()),
    total: z.number(),
    limit: z.number(),
    cursors: z.object({ after: z.string().nullable().optional() }).optional(),
  }),
});

/** @internal */
export const RawUserProfileSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  display_name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  product: z.string().nullable().optional(),
  followers: z.object({ total: z.number() }).optional(),
});

/** @internal */
export const RawAudioFeaturesSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  danceability: z.number(),
  energy: z.number(),
  valence: z.number(),
  tempo: z.number(),
  loudness: z.number(),
  key: z.number(),
  mode: z.number(),
  acousticness: z.number(),
  instrumentalness: z.number(),
  liveness: z.number(),
  speechiness: z.number(),
  duration_ms: z.number(),
  time_signature: z.number(),
});

/** @internal */
export const RawRecommendationsEnvelopeSchema = z.object({
  tracks: z.array(z.unknown()),
});

/** @internal */
export const RawPageEnvelopeSchema = z.object({
  items: z.array(z.unknown()),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

/** @internal */
export const RawSearchEnvelopeSchema = z.object({
  tracks: RawPageEnvelopeSchema.optional(),
  albums: RawPageEnvelopeSchema.optional(),
  artists: RawPageEnvelopeSchema.optional(),
  playlists: RawPageEnvelopeSchema.optional(),
  shows: RawPageEnvelopeSchema.optional(),
  episodes: RawPageEnvelopeSchema.optional(),
  audiobooks: RawPageEnvelopeSchema.optional(),
});

/** @internal */
export function invalidArg(message: string): CatalogError {
  return { exitCode: 1, code: "INVALID_ARGUMENT", message };
}

/** @internal */
export function apiErrorResult(message: string): CatalogError {
  return { exitCode: 3, code: "API_ERROR", message };
}

/**
 * Parse a paginated Spotify envelope, dropping `null`/`undefined` (and optional unavailable entity stubs) and mapping
 * each item cleanly (D5, I2).
 *
 * @internal
 */
export function parseCatalogPage<T>(
  raw: unknown,
  options: {
    readonly errorMessage: string;
    readonly parseItem: (rawItem: unknown, currentCount: number) => T | undefined;
    readonly skipStubType?: string;
    readonly searched?: readonly ResolvedMatch[] | undefined;
  },
): Result<CatalogPage<T>, CatalogError> {
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult(options.errorMessage));
  }
  const items: T[] = [];
  for (const rawItem of envelope.data.items) {
    if (rawItem === null || rawItem === undefined) continue;
    if (options.skipStubType !== undefined && isUnavailableEntityStub(rawItem, options.skipStubType)) continue;
    const normalized = options.parseItem(rawItem, items.length);
    if (normalized === undefined) {
      return err(apiErrorResult(options.errorMessage));
    }
    items.push(normalized);
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
    ...(options.searched !== undefined && options.searched.length > 0 ? { searched: options.searched } : {}),
  });
}
