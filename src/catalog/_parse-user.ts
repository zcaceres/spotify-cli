/**
 * Internal user-profile, top-items, audio-features, and recommendations parsers for `src/catalog/`.
 *
 * @internal
 * @module
 */

import type { ResolvedMatch } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import { parseArtist, parseTrack } from "./_parse-entities.ts";
import {
  apiErrorResult,
  parseCatalogPage,
  RawAudioFeaturesSchema,
  RawRecommendationsEnvelopeSchema,
  RawUserProfileSchema,
} from "./_schemas.ts";
import type {
  Artist,
  AudioFeatures,
  CatalogError,
  Recommendations,
  TopItemsPage,
  TopType,
  Track,
  UserProfile,
} from "./nouns.ts";

/**
 * Validate and normalize a raw Spotify `GET /me` object into {@link UserProfile} (CL-10, D5, D6, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link UserProfile} or `API_ERROR`.
 */
export function parseUserProfile(raw: unknown): Result<UserProfile, CatalogError> {
  const parsed = RawUserProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid user profile response from Spotify"));
  }
  const data = parsed.data;
  const displayName =
    data.display_name !== null && data.display_name !== undefined && data.display_name.length > 0
      ? data.display_name
      : data.id;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:user:${data.id}`,
    display_name: displayName,
    ...(data.email !== null && data.email !== undefined && data.email.length > 0 ? { email: data.email } : {}),
    ...(data.country !== null && data.country !== undefined && data.country.length > 0
      ? { country: data.country }
      : {}),
    ...(data.product !== null && data.product !== undefined && data.product.length > 0
      ? { product: data.product }
      : {}),
    followers: data.followers?.total ?? 0,
  });
}

/**
 * Validate and normalize a raw Spotify `GET /me/top/{type}` page into {@link TopItemsPage} (CL-10, D5, D6, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param type - Requested top item type (`"artists"` or `"tracks"`).
 * @returns Normalized {@link TopItemsPage} or `API_ERROR`.
 */
export function parseTopItems(raw: unknown, type: TopType): Result<TopItemsPage, CatalogError> {
  switch (type) {
    case "tracks": {
      const page = parseCatalogPage<Track>(raw, {
        errorMessage: "Invalid top items response from Spotify",
        parseItem: (rawItem) => {
          const parsed = parseTrack(rawItem);
          return parsed.ok ? parsed.value : undefined;
        },
      });
      if (!page.ok) return page;
      return ok({ type: "tracks", ...page.value });
    }
    case "artists": {
      const page = parseCatalogPage<Artist>(raw, {
        errorMessage: "Invalid top items response from Spotify",
        parseItem: (rawItem) => {
          const parsed = parseArtist(rawItem);
          return parsed.ok ? parsed.value : undefined;
        },
      });
      if (!page.ok) return page;
      return ok({ type: "artists", ...page.value });
    }
    default:
      return type satisfies never;
  }
}

/**
 * Validate and normalize a raw Spotify `GET /audio-features/{id}` object into {@link AudioFeatures} (CL-11, D3, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @param searched - Optional search-then-act trace.
 * @returns Normalized {@link AudioFeatures} or `API_ERROR`.
 */
export function parseAudioFeatures(
  raw: unknown,
  searched?: readonly ResolvedMatch[],
): Result<AudioFeatures, CatalogError> {
  const parsed = RawAudioFeaturesSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiErrorResult("Invalid audio features response from Spotify"));
  }
  const data = parsed.data;
  return ok({
    id: data.id,
    uri: data.uri ?? `spotify:track:${data.id}`,
    danceability: data.danceability,
    energy: data.energy,
    valence: data.valence,
    tempo: data.tempo,
    loudness: data.loudness,
    key: data.key,
    mode: data.mode,
    acousticness: data.acousticness,
    instrumentalness: data.instrumentalness,
    liveness: data.liveness,
    speechiness: data.speechiness,
    duration_ms: data.duration_ms,
    time_signature: data.time_signature,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Validate and normalize a raw Spotify `GET /recommendations` object into {@link Recommendations} (CL-11, D3, D5, I2).
 *
 * @param raw - Untrusted JSON body from Spotify.
 * @returns Normalized {@link Recommendations} or `API_ERROR`.
 */
export function parseRecommendations(raw: unknown): Result<Recommendations, CatalogError> {
  const envelope = RawRecommendationsEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid recommendations response from Spotify"));
  }
  const tracks: Track[] = [];
  for (const rawTrack of envelope.data.tracks) {
    if (rawTrack === null || rawTrack === undefined) continue;
    const parsed = parseTrack(rawTrack);
    if (!parsed.ok) {
      return err(apiErrorResult("Invalid recommendations response from Spotify"));
    }
    tracks.push(parsed.value);
  }
  return ok({ tracks });
}
