/**
 * Internal input-validation and batch-helper verbs for `src/catalog/`.
 *
 * @internal
 * @module
 */

import { parseEntityReference } from "../shared/entity.ts";
import { chunkArray, parseBatchLines, parseStrictInt } from "../shared/parse.ts";
import { err, ok, type Result } from "../shared/types.ts";
import { invalidArg } from "./_schemas.ts";
import {
  type ArtistAlbumGroup,
  CATALOG_MAX_PAGE_LIMIT,
  type CatalogEntityType,
  type CatalogError,
  type CatalogPagination,
  type CatalogTarget,
  type FollowingPagination,
  LIBRARY_MAX_URIS_PER_REQUEST,
  type RawCatalogPagination,
  type RawFollowingPagination,
  type RawRecommendationsInput,
  type RawSearchInput,
  type RawTopInput,
  type RawTrackFindInput,
  RECOMMENDATIONS_MAX_LIMIT,
  type RecommendationsInput,
  type ResolvedLibraryItem,
  type SearchInput,
  type SearchType,
  type TopInput,
  type TopTimeRange,
  type TrackFindInput,
  type ValidatedLibraryInput,
} from "./nouns.ts";

const VALID_SEARCH_TYPES: readonly SearchType[] = [
  "track",
  "album",
  "artist",
  "playlist",
  "show",
  "episode",
  "audiobook",
];
const VALID_SEARCH_TYPE_SET = new Set<string>(VALID_SEARCH_TYPES);

const VALID_ARTIST_ALBUM_GROUPS: readonly ArtistAlbumGroup[] = ["album", "single", "appears_on", "compilation"];
const VALID_ARTIST_ALBUM_GROUP_SET = new Set<string>(VALID_ARTIST_ALBUM_GROUPS);

const SEARCH_USAGE = "Usage: spotify search <query> [--type track,album,...] [--limit N] [--offset N]";
const TRACK_FIND_USAGE = "Usage: spotify track find --title <title> --artist <artist>";
const TOP_USAGE = "Usage: spotify user top <artists|tracks> [--time-range short|medium|long] [--limit N] [--offset N]";
const RECOMMENDATIONS_USAGE =
  "Usage: spotify track recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>]";

const TIME_RANGE_MAP: Readonly<Record<string, TopTimeRange>> = {
  short: "short_term",
  medium: "medium_term",
  long: "long_term",
  short_term: "short_term",
  medium_term: "medium_term",
  long_term: "long_term",
};

function indefiniteArticleFor(type: CatalogEntityType): "a" | "an" {
  return type === "album" || type === "artist" || type === "episode" || type === "audiobook" ? "an" : "a";
}

function isSearchType(value: string): value is SearchType {
  return VALID_SEARCH_TYPE_SET.has(value);
}

function isArtistAlbumGroup(value: string): value is ArtistAlbumGroup {
  return VALID_ARTIST_ALBUM_GROUP_SET.has(value);
}

function parseCommaEnumSet<T extends string>(
  raw: string,
  isValid: (token: string) => token is T,
  formatError: (badToken: string) => string,
): Result<readonly T[], CatalogError> {
  const tokens = raw.split(",").map((token) => token.trim());
  const values: T[] = [];
  const seen = new Set<T>();
  for (const token of tokens) {
    if (!isValid(token)) {
      return err(invalidArg(formatError(token)));
    }
    if (!seen.has(token)) {
      seen.add(token);
      values.push(token);
    }
  }
  return ok(values);
}

/**
 * Validate optional `--limit` and `--offset` flags as strict base-10 integers (D13, I7).
 *
 * @param input - Raw string flag values from the CLI or harness.
 * @param maxLimit - Upper bound for `--limit` (defaults to {@link CATALOG_MAX_PAGE_LIMIT}).
 * @returns Validated pagination options or `INVALID_ARGUMENT`.
 */
export function validateCatalogPagination(
  input: RawCatalogPagination,
  maxLimit: number = CATALOG_MAX_PAGE_LIMIT,
): Result<CatalogPagination, CatalogError> {
  let limit: number | undefined;
  let offset: number | undefined;

  if (input.limit !== undefined) {
    const parsed = parseStrictInt(input.limit);
    if (parsed === undefined || parsed < 1 || parsed > maxLimit) {
      return err(invalidArg(`--limit must be an integer between 1 and ${maxLimit}`));
    }
    limit = parsed;
  }

  if (input.offset !== undefined) {
    const parsed = parseStrictInt(input.offset);
    if (parsed === undefined || parsed < 0) {
      return err(invalidArg("--offset must be a non-negative integer"));
    }
    offset = parsed;
  }

  return ok({
    ...(limit !== undefined ? { limit } : {}),
    ...(offset !== undefined ? { offset } : {}),
  });
}

/**
 * Validate `spotify search` query, `--type`, `--limit`, and `--offset` flags (CL-1, D2, D13, I7).
 *
 * @param raw - Raw search inputs from the CLI or harness.
 * @returns Validated {@link SearchInput} or `INVALID_ARGUMENT`.
 */
export function validateSearchInput(raw: RawSearchInput): Result<SearchInput, CatalogError> {
  const query = raw.query?.trim() ?? "";
  if (query.length === 0) {
    return err(invalidArg(SEARCH_USAGE));
  }

  const types = parseCommaEnumSet(
    raw.type ?? "track",
    isSearchType,
    (token) => `Invalid search type "${token}". Valid types: ${VALID_SEARCH_TYPES.join(", ")}`,
  );
  if (!types.ok) return types;

  const pagination = validateCatalogPagination(
    {
      ...(raw.limit !== undefined ? { limit: raw.limit } : {}),
      ...(raw.offset !== undefined ? { offset: raw.offset } : {}),
    },
    CATALOG_MAX_PAGE_LIMIT,
  );
  if (!pagination.ok) return pagination;

  return ok({
    query,
    types: types.value,
    ...(pagination.value.limit !== undefined ? { limit: pagination.value.limit } : {}),
    ...(pagination.value.offset !== undefined ? { offset: pagination.value.offset } : {}),
  });
}

/**
 * Validate a single catalog target argument (URI, share URL, bare 22-char ID, or search query) (D7, D10, I3).
 *
 * @param raw - Raw positional argument from the CLI or harness.
 * @param expectedType - Expected Spotify entity type for URI/URL validation.
 * @param usage - Usage string returned when the target argument is omitted.
 * @returns Validated {@link CatalogTarget} or `INVALID_ARGUMENT`.
 */
export function validateCatalogTarget(
  raw: string | undefined,
  expectedType: CatalogEntityType,
  usage: string,
): Result<CatalogTarget, CatalogError> {
  if (raw === undefined || raw.trim().length === 0) {
    return err(invalidArg(usage));
  }

  const parsed = parseEntityReference(raw);
  if (!parsed.ok) {
    return err(invalidArg(parsed.error));
  }

  const ref = parsed.value;
  switch (ref.kind) {
    case "uri":
      if (ref.type !== expectedType) {
        return err(invalidArg(`Expected ${indefiniteArticleFor(expectedType)} ${expectedType} URI, got ${ref.type}`));
      }
      return ok({ kind: "id", id: ref.id });
    case "id":
      return ok({ kind: "id", id: ref.id });
    case "query":
      return ok({ kind: "query", query: ref.query });
    default:
      return ref satisfies never;
  }
}

/**
 * Validate `spotify track find --title <title> --artist <artist>` flags (CL-2, D13, I7).
 *
 * @param raw - Raw `--title` and `--artist` flag values.
 * @returns Validated {@link TrackFindInput} with escaped Spotify search query, or `INVALID_ARGUMENT`.
 */
export function validateTrackFindInput(raw: RawTrackFindInput): Result<TrackFindInput, CatalogError> {
  const title = raw.title?.trim() ?? "";
  const artist = raw.artist?.trim() ?? "";
  if (title.length === 0 || artist.length === 0) {
    return err(invalidArg(TRACK_FIND_USAGE));
  }
  const escapedTitle = title.replace(/"/g, '\\"');
  const escapedArtist = artist.replace(/"/g, '\\"');
  return ok({
    title,
    artist,
    query: `track:"${escapedTitle}" artist:"${escapedArtist}"`,
  });
}

/**
 * Validate optional `--include-groups` values on `artist albums` (CL-4, D13, I7).
 *
 * @param raw - Raw comma-separated `--include-groups` flag value.
 * @returns Deduplicated array of valid groups (or `undefined` if omitted), or `INVALID_ARGUMENT`.
 */
export function validateArtistAlbumGroups(
  raw: string | undefined,
): Result<readonly ArtistAlbumGroup[] | undefined, CatalogError> {
  if (raw === undefined) return ok(undefined);
  return parseCommaEnumSet(
    raw,
    isArtistAlbumGroup,
    (token) => `Invalid --include-groups value "${token}". Valid values: ${VALID_ARTIST_ALBUM_GROUPS.join(", ")}`,
  );
}

/**
 * Validate cursor pagination (`--limit 1..50` and optional non-empty `--after`) for `artist following` (CL-8, D13, I7).
 *
 * @param input - Raw cursor pagination flag values.
 * @returns Validated {@link FollowingPagination} or `INVALID_ARGUMENT`.
 */
export function validateFollowingPagination(input: RawFollowingPagination): Result<FollowingPagination, CatalogError> {
  const limitResult = validateCatalogPagination(
    { ...(input.limit !== undefined ? { limit: input.limit } : {}) },
    CATALOG_MAX_PAGE_LIMIT,
  );
  if (!limitResult.ok) return limitResult;

  let after: string | undefined;
  if (input.after !== undefined) {
    const trimmed = input.after.trim();
    if (trimmed.length === 0) {
      return err(invalidArg("--after cannot be empty"));
    }
    after = trimmed;
  }

  return ok({
    ...(limitResult.value.limit !== undefined ? { limit: limitResult.value.limit } : {}),
    ...(after !== undefined ? { after } : {}),
  });
}

/**
 * Parse lines from `--uris-file` or piped stdin `-`, trimming whitespace and ignoring blanks and `#` comments (D10, D43).
 *
 * @param content - Raw UTF-8 text content.
 * @returns Non-empty non-comment lines in order.
 */
export function parseCatalogBatchLines(content: string): readonly string[] {
  return parseBatchLines(content);
}

/**
 * Validate batch item inputs for library `save`/`remove` and artist `follow`/`unfollow` (CL-9, D7, D43, I3, I7).
 *
 * @param rawInputs - Concatenated positional, `--uris-file`, and stdin inputs.
 * @param expectedType - Required Spotify catalog entity type.
 * @param usage - Usage string returned when `rawInputs` is empty.
 * @returns Validated list of {@link ValidatedLibraryInput} entries or `INVALID_ARGUMENT`.
 */
export function validateLibraryInputs(
  rawInputs: readonly string[],
  expectedType: CatalogEntityType,
  usage: string,
): Result<readonly ValidatedLibraryInput[], CatalogError> {
  if (rawInputs.length === 0) {
    return err(invalidArg(usage));
  }

  const validated: ValidatedLibraryInput[] = [];
  for (const rawInput of rawInputs) {
    const parsed = parseEntityReference(rawInput);
    if (!parsed.ok) {
      return err(invalidArg(parsed.error));
    }
    const ref = parsed.value;
    switch (ref.kind) {
      case "uri":
        if (ref.type !== expectedType) {
          return err(invalidArg(`Expected ${indefiniteArticleFor(expectedType)} ${expectedType} URI, got ${ref.type}`));
        }
        validated.push({ kind: "id", id: ref.id, uri: `spotify:${expectedType}:${ref.id}` });
        break;
      case "id":
        validated.push({ kind: "id", id: ref.id, uri: `spotify:${expectedType}:${ref.id}` });
        break;
      case "query":
        validated.push({ kind: "query", query: ref.query });
        break;
      default:
        return ref satisfies never;
    }
  }

  return ok(validated);
}

/**
 * Deduplicate resolved library items by canonical `uri`, preserving first-seen order and keeping any resolved summary (D43).
 *
 * @param items - Resolved library items in input order.
 * @returns Deduplicated items.
 */
export function dedupeLibraryItems(items: readonly ResolvedLibraryItem[]): readonly ResolvedLibraryItem[] {
  const result: ResolvedLibraryItem[] = [];
  const indexByUri = new Map<string, number>();

  for (const item of items) {
    const existingIndex = indexByUri.get(item.uri);
    if (existingIndex === undefined) {
      indexByUri.set(item.uri, result.length);
      result.push(item);
    } else {
      const existing = result[existingIndex];
      if (existing !== undefined && existing.summary === undefined && item.summary !== undefined) {
        result[existingIndex] = item;
      }
    }
  }

  return result;
}

/**
 * Partition library/follow URIs into ordered chunks of at most `maxSize` (default `40`) for `/me/library` (CL-9, D43, I5).
 *
 * @param uris - Canonical Spotify URIs to chunk.
 * @param maxSize - Maximum URIs per chunk (defaults to {@link LIBRARY_MAX_URIS_PER_REQUEST}).
 * @returns Ordered non-empty URI chunks.
 */
export function chunkLibraryUris(
  uris: readonly string[],
  maxSize: number = LIBRARY_MAX_URIS_PER_REQUEST,
): readonly (readonly string[])[] {
  return chunkArray(uris, maxSize);
}

/**
 * Validate `user top` inputs (`artists|tracks`, normalized `--time-range`, and pagination) (CL-10, D6, D13, I7).
 *
 * @param raw - Raw CLI/harness flags and positional type.
 * @returns Validated {@link TopInput} or `INVALID_ARGUMENT`.
 */
export function validateTopInput(raw: RawTopInput): Result<TopInput, CatalogError> {
  if (raw.type !== "artists" && raw.type !== "tracks") {
    return err(invalidArg(TOP_USAGE));
  }

  let timeRange: TopTimeRange | undefined;
  if (raw.timeRange !== undefined) {
    const normalized = TIME_RANGE_MAP[raw.timeRange.trim()];
    if (normalized === undefined) {
      return err(
        invalidArg(
          `Invalid --time-range "${raw.timeRange}". Must be short, medium, long, short_term, medium_term, or long_term`,
        ),
      );
    }
    timeRange = normalized;
  }

  const pagination = validateCatalogPagination(
    {
      ...(raw.limit !== undefined ? { limit: raw.limit } : {}),
      ...(raw.offset !== undefined ? { offset: raw.offset } : {}),
    },
    CATALOG_MAX_PAGE_LIMIT,
  );
  if (!pagination.ok) return pagination;

  return ok({
    type: raw.type,
    ...(timeRange !== undefined ? { timeRange } : {}),
    ...(pagination.value.limit !== undefined ? { limit: pagination.value.limit } : {}),
    ...(pagination.value.offset !== undefined ? { offset: pagination.value.offset } : {}),
  });
}

function parseSeedList(raw: string | undefined): Result<readonly string[] | undefined, CatalogError> {
  if (raw === undefined) return ok(undefined);
  const tokens = raw.split(",").map((token) => token.trim());
  if (tokens.some((token) => token.length === 0)) {
    return err(invalidArg(RECOMMENDATIONS_USAGE));
  }
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!seen.has(token)) {
      seen.add(token);
      deduped.push(token);
    }
  }
  return ok(deduped);
}

/**
 * Validate `track recommendations` seeds and optional `--limit` (`1..100`) (CL-11, D3, D13, I7).
 *
 * @param raw - Raw seed and limit flag values.
 * @returns Validated {@link RecommendationsInput} or `INVALID_ARGUMENT`.
 */
export function validateRecommendationsInput(raw: RawRecommendationsInput): Result<RecommendationsInput, CatalogError> {
  const seedTracks = parseSeedList(raw.seedTracks);
  if (!seedTracks.ok) return seedTracks;
  const seedArtists = parseSeedList(raw.seedArtists);
  if (!seedArtists.ok) return seedArtists;
  const seedGenres = parseSeedList(raw.seedGenres);
  if (!seedGenres.ok) return seedGenres;

  if (seedTracks.value === undefined && seedArtists.value === undefined && seedGenres.value === undefined) {
    return err(invalidArg(RECOMMENDATIONS_USAGE));
  }

  const limitResult = validateCatalogPagination(
    { ...(raw.limit !== undefined ? { limit: raw.limit } : {}) },
    RECOMMENDATIONS_MAX_LIMIT,
  );
  if (!limitResult.ok) return limitResult;

  return ok({
    ...(seedTracks.value !== undefined ? { seedTracks: seedTracks.value } : {}),
    ...(seedArtists.value !== undefined ? { seedArtists: seedArtists.value } : {}),
    ...(seedGenres.value !== undefined ? { seedGenres: seedGenres.value } : {}),
    ...(limitResult.value.limit !== undefined ? { limit: limitResult.value.limit } : {}),
  });
}
