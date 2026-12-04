import { z } from "zod";
import { parseEntityReference, type ResolvedMatch } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import {
  type Album,
  type AlbumTrack,
  type Artist,
  type ArtistAlbum,
  type ArtistAlbumGroup,
  type Audiobook,
  type AudioFeatures,
  CATALOG_MAX_PAGE_LIMIT,
  type CatalogEntityType,
  type CatalogError,
  type CatalogPage,
  type CatalogPagination,
  type CatalogTarget,
  type Chapter,
  type Episode,
  type FollowedArtistsPage,
  type FollowingPagination,
  LIBRARY_MAX_URIS_PER_REQUEST,
  type RawCatalogPagination,
  type RawFollowingPagination,
  type RawRecommendationsInput,
  type RawSearchInput,
  type RawTopInput,
  type RawTrackFindInput,
  RECOMMENDATIONS_MAX_LIMIT,
  type Recommendations,
  type RecommendationsInput,
  type ResolvedLibraryItem,
  type SavedItem,
  type SearchAlbum,
  type SearchArtist,
  type SearchAudiobook,
  type SearchEpisode,
  type SearchInput,
  type SearchPlaylist,
  type SearchResults,
  type SearchShow,
  type SearchTrack,
  type SearchType,
  type Show,
  type TopInput,
  type TopItemsPage,
  type TopTimeRange,
  type TopType,
  type Track,
  type TrackFindInput,
  type UserProfile,
  type ValidatedLibraryInput,
} from "./nouns.ts";

const STRICT_INT_RE = /^-?\d+$/;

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

const ArtistRefSchema = z.object({
  name: z.string(),
});

const RawTrackSchema = z.object({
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

const RawAlbumSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  artists: z.array(ArtistRefSchema),
  album_type: z.string().optional(),
  release_date: z.string().optional(),
  total_tracks: z.number().optional(),
  label: z.string().optional(),
});

const RawAlbumTrackSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  artists: z.array(ArtistRefSchema),
  duration_ms: z.number(),
  track_number: z.number().optional(),
  disc_number: z.number().optional(),
  explicit: z.boolean().optional(),
});

const RawArtistSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  genres: z.array(z.string()).optional(),
  followers: z.object({ total: z.number() }).optional(),
  popularity: z.number().optional(),
});

const RawSearchPlaylistSchema = z.object({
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

const RawSearchShowSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  publisher: z.string().optional(),
  total_episodes: z.number().optional(),
});

const RawSearchEpisodeSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
  duration_ms: z.number(),
  release_date: z.string().optional(),
});

const RawSearchAudiobookSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  authors: z.array(z.object({ name: z.string() })).optional(),
  total_chapters: z.number().optional(),
});

const RawShowSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  publisher: z.string().optional(),
  description: z.string().nullable().optional(),
  total_episodes: z.number().optional(),
  explicit: z.boolean().optional(),
});

const RawEpisodeSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
  description: z.string().nullable().optional(),
  duration_ms: z.number(),
  release_date: z.string().optional(),
  explicit: z.boolean().optional(),
});

const RawAudiobookSchema = z.object({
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

const RawChapterSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  name: z.string(),
  chapter_number: z.number().optional(),
  description: z.string().nullable().optional(),
  duration_ms: z.number(),
  release_date: z.string().optional(),
  explicit: z.boolean().optional(),
});

const RawSavedWrapperSchema = z.object({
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

function isUnavailableEntityStub(raw: unknown, expectedType: string): boolean {
  const parsed = RawUnavailableEntityStubSchema.safeParse(raw);
  return parsed.success && parsed.data.type === expectedType;
}

const RawFollowedArtistsEnvelopeSchema = z.object({
  artists: z.object({
    items: z.array(z.unknown()),
    total: z.number(),
    limit: z.number(),
    cursors: z.object({ after: z.string().nullable().optional() }).optional(),
  }),
});

const RawUserProfileSchema = z.object({
  id: z.string(),
  uri: z.string().optional(),
  display_name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  product: z.string().nullable().optional(),
  followers: z.object({ total: z.number() }).optional(),
});

const RawAudioFeaturesSchema = z.object({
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

const RawRecommendationsEnvelopeSchema = z.object({
  tracks: z.array(z.unknown()),
});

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

const RawPageEnvelopeSchema = z.object({
  items: z.array(z.unknown()),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

const RawSearchEnvelopeSchema = z.object({
  tracks: RawPageEnvelopeSchema.optional(),
  albums: RawPageEnvelopeSchema.optional(),
  artists: RawPageEnvelopeSchema.optional(),
  playlists: RawPageEnvelopeSchema.optional(),
  shows: RawPageEnvelopeSchema.optional(),
  episodes: RawPageEnvelopeSchema.optional(),
  audiobooks: RawPageEnvelopeSchema.optional(),
});

function invalidArg(message: string): CatalogError {
  return { exitCode: 1, code: "INVALID_ARGUMENT", message };
}

function apiErrorResult(message: string): CatalogError {
  return { exitCode: 3, code: "API_ERROR", message };
}

function parseStrictInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!STRICT_INT_RE.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function indefiniteArticleFor(type: CatalogEntityType): "a" | "an" {
  return type === "album" || type === "artist" || type === "episode" || type === "audiobook" ? "an" : "a";
}

function isSearchType(value: string): value is SearchType {
  return VALID_SEARCH_TYPE_SET.has(value);
}

function isArtistAlbumGroup(value: string): value is ArtistAlbumGroup {
  return VALID_ARTIST_ALBUM_GROUP_SET.has(value);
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

  const rawTypeString = raw.type ?? "track";
  const tokens = rawTypeString.split(",").map((token) => token.trim());
  const types: SearchType[] = [];
  const seen = new Set<SearchType>();

  for (const token of tokens) {
    if (!isSearchType(token)) {
      return err(invalidArg(`Invalid search type "${token}". Valid types: ${VALID_SEARCH_TYPES.join(", ")}`));
    }
    if (!seen.has(token)) {
      seen.add(token);
      types.push(token);
    }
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
    query,
    types,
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
  const tokens = raw.split(",").map((token) => token.trim());
  const groups: ArtistAlbumGroup[] = [];
  const seen = new Set<ArtistAlbumGroup>();

  for (const token of tokens) {
    if (!isArtistAlbumGroup(token)) {
      return err(
        invalidArg(`Invalid --include-groups value "${token}". Valid values: ${VALID_ARTIST_ALBUM_GROUPS.join(", ")}`),
      );
    }
    if (!seen.has(token)) {
      seen.add(token);
      groups.push(token);
    }
  }

  return ok(groups);
}

function parseBucket<T>(
  rawBucket: z.infer<typeof RawPageEnvelopeSchema>,
  parseItem: (rawItem: unknown) => T | undefined,
): Result<CatalogPage<T>, CatalogError> {
  const items: T[] = [];
  for (const rawItem of rawBucket.items) {
    if (rawItem === null || rawItem === undefined) continue;
    const normalized = parseItem(rawItem);
    if (normalized === undefined) {
      return err(apiErrorResult("Invalid search response from Spotify"));
    }
    items.push(normalized);
  }
  return ok({
    items,
    total: rawBucket.total,
    limit: rawBucket.limit,
    offset: rawBucket.offset,
  });
}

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
    return err(apiErrorResult("Invalid search response from Spotify"));
  }

  const data = envelope.data;
  for (const requestedType of types) {
    switch (requestedType) {
      case "track":
        if (data.tracks === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
        break;
      case "album":
        if (data.albums === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
        break;
      case "artist":
        if (data.artists === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
        break;
      case "playlist":
        if (data.playlists === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
        break;
      case "show":
        if (data.shows === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
        break;
      case "episode":
        if (data.episodes === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
        break;
      case "audiobook":
        if (data.audiobooks === undefined) return err(apiErrorResult("Invalid search response from Spotify"));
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
    const parsed = parseBucket<SearchTrack>(data.tracks, (entry) => {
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
    });
    if (!parsed.ok) return parsed;
    tracks = parsed.value;
  }

  if (data.albums !== undefined) {
    const parsed = parseBucket<SearchAlbum>(data.albums, (entry) => {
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
    });
    if (!parsed.ok) return parsed;
    albums = parsed.value;
  }

  if (data.artists !== undefined) {
    const parsed = parseBucket<SearchArtist>(data.artists, (entry) => {
      const item = RawArtistSchema.safeParse(entry);
      if (!item.success) return undefined;
      return {
        id: item.data.id,
        uri: item.data.uri ?? `spotify:artist:${item.data.id}`,
        name: item.data.name,
        genres: item.data.genres ?? [],
        followers: item.data.followers?.total ?? 0,
      };
    });
    if (!parsed.ok) return parsed;
    artists = parsed.value;
  }

  if (data.playlists !== undefined) {
    const parsed = parseBucket<SearchPlaylist>(data.playlists, (entry) => {
      const item = RawSearchPlaylistSchema.safeParse(entry);
      if (!item.success) return undefined;
      return {
        id: item.data.id,
        uri: item.data.uri ?? `spotify:playlist:${item.data.id}`,
        name: item.data.name,
        owner: item.data.owner?.display_name ?? item.data.owner?.id ?? "unknown",
        total: item.data.items?.total ?? item.data.tracks?.total ?? 0,
      };
    });
    if (!parsed.ok) return parsed;
    playlists = parsed.value;
  }

  if (data.shows !== undefined) {
    const parsed = parseBucket<SearchShow>(data.shows, (entry) => {
      const item = RawSearchShowSchema.safeParse(entry);
      if (!item.success) return undefined;
      return {
        id: item.data.id,
        uri: item.data.uri ?? `spotify:show:${item.data.id}`,
        name: item.data.name,
        publisher: item.data.publisher ?? "unknown",
        total_episodes: item.data.total_episodes ?? 0,
      };
    });
    if (!parsed.ok) return parsed;
    shows = parsed.value;
  }

  if (data.episodes !== undefined) {
    const parsed = parseBucket<SearchEpisode>(data.episodes, (entry) => {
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
    });
    if (!parsed.ok) return parsed;
    episodes = parsed.value;
  }

  if (data.audiobooks !== undefined) {
    const parsed = parseBucket<SearchAudiobook>(data.audiobooks, (entry) => {
      const item = RawSearchAudiobookSchema.safeParse(entry);
      if (!item.success) return undefined;
      return {
        id: item.data.id,
        uri: item.data.uri ?? `spotify:audiobook:${item.data.id}`,
        name: item.data.name,
        authors: item.data.authors?.map((author) => author.name) ?? [],
        total_chapters: item.data.total_chapters ?? 0,
      };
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
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid album tracks response from Spotify"));
  }
  const items: AlbumTrack[] = [];
  for (const rawItem of envelope.data.items) {
    if (rawItem === null || rawItem === undefined) continue;
    const parsed = RawAlbumTrackSchema.safeParse(rawItem);
    if (!parsed.success) {
      return err(apiErrorResult("Invalid album tracks response from Spotify"));
    }
    items.push({
      id: parsed.data.id,
      uri: parsed.data.uri ?? `spotify:track:${parsed.data.id}`,
      name: parsed.data.name,
      artists: parsed.data.artists.map((artist) => artist.name),
      duration_ms: parsed.data.duration_ms,
      track_number: parsed.data.track_number ?? items.length + 1,
      disc_number: parsed.data.disc_number ?? 1,
      explicit: parsed.data.explicit ?? false,
    });
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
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
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid artist albums response from Spotify"));
  }
  const items: ArtistAlbum[] = [];
  for (const rawItem of envelope.data.items) {
    if (rawItem === null || rawItem === undefined) continue;
    const parsed = RawAlbumSchema.safeParse(rawItem);
    if (!parsed.success) {
      return err(apiErrorResult("Invalid artist albums response from Spotify"));
    }
    items.push({
      id: parsed.data.id,
      uri: parsed.data.uri ?? `spotify:album:${parsed.data.id}`,
      name: parsed.data.name,
      artists: parsed.data.artists.map((artist) => artist.name),
      album_type: parsed.data.album_type ?? "album",
      release_date: parsed.data.release_date ?? "",
      total_tracks: parsed.data.total_tracks ?? 0,
    });
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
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
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid show episodes response from Spotify"));
  }
  const items: Episode[] = [];
  for (const rawItem of envelope.data.items) {
    if (rawItem === null || rawItem === undefined || isUnavailableEntityStub(rawItem, "episode")) continue;
    const parsed = RawEpisodeSchema.safeParse(rawItem);
    if (!parsed.success) {
      return err(apiErrorResult("Invalid show episodes response from Spotify"));
    }
    const data = parsed.data;
    items.push({
      id: data.id,
      uri: data.uri ?? `spotify:episode:${data.id}`,
      name: data.name,
      ...(data.show?.name !== undefined ? { show: data.show.name } : {}),
      description: data.description ?? "",
      duration_ms: data.duration_ms,
      release_date: data.release_date ?? "",
      explicit: data.explicit ?? false,
    });
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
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
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid audiobook chapters response from Spotify"));
  }
  const items: Chapter[] = [];
  for (const rawItem of envelope.data.items) {
    if (rawItem === null || rawItem === undefined) continue;
    const parsed = RawChapterSchema.safeParse(rawItem);
    if (!parsed.success) {
      return err(apiErrorResult("Invalid audiobook chapters response from Spotify"));
    }
    const data = parsed.data;
    items.push({
      id: data.id,
      uri: data.uri ?? `spotify:chapter:${data.id}`,
      name: data.name,
      chapter_number: data.chapter_number ?? items.length + 1,
      description: data.description ?? "",
      duration_ms: data.duration_ms,
      release_date: data.release_date ?? "",
      explicit: data.explicit ?? false,
    });
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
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
  const lines: string[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
    lines.push(trimmed);
  }
  return lines;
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
  const chunks: (readonly string[])[] = [];
  for (let start = 0; start < uris.length; start += maxSize) {
    chunks.push(uris.slice(start, start + maxSize));
  }
  return chunks;
}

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
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid saved audiobooks response from Spotify"));
  }
  const items: SavedItem<Audiobook>[] = [];
  for (const rawEntry of envelope.data.items) {
    if (rawEntry === null || rawEntry === undefined || isUnavailableEntityStub(rawEntry, "audiobook")) continue;
    const parsed = parseAudiobook(rawEntry);
    if (!parsed.ok) {
      return err(apiErrorResult("Invalid saved audiobooks response from Spotify"));
    }
    items.push({ item: parsed.value });
  }
  return ok({
    items,
    total: envelope.data.total,
    limit: envelope.data.limit,
    offset: envelope.data.offset,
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
  return ok(tokens);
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
  const envelope = RawPageEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return err(apiErrorResult("Invalid top items response from Spotify"));
  }

  switch (type) {
    case "tracks": {
      const items: Track[] = [];
      for (const rawItem of envelope.data.items) {
        if (rawItem === null || rawItem === undefined) continue;
        const parsed = parseTrack(rawItem);
        if (!parsed.ok) {
          return err(apiErrorResult("Invalid top items response from Spotify"));
        }
        items.push(parsed.value);
      }
      return ok({
        type: "tracks",
        items,
        total: envelope.data.total,
        limit: envelope.data.limit,
        offset: envelope.data.offset,
      });
    }
    case "artists": {
      const items: Artist[] = [];
      for (const rawItem of envelope.data.items) {
        if (rawItem === null || rawItem === undefined) continue;
        const parsed = parseArtist(rawItem);
        if (!parsed.ok) {
          return err(apiErrorResult("Invalid top items response from Spotify"));
        }
        items.push(parsed.value);
      }
      return ok({
        type: "artists",
        items,
        total: envelope.data.total,
        limit: envelope.data.limit,
        offset: envelope.data.offset,
      });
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
