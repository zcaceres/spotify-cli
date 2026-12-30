import { z } from "zod";
import type { EntityType, ItemSummary } from "../../shared/entity.ts";
import { err, ok, type Result } from "../../shared/types.ts";

/** Plural Spotify Web API path segment and `/search` bucket key per {@link EntityType}. */
export const ENTITY_PLURAL_PATH: Readonly<Record<EntityType, string>> = {
  track: "tracks",
  album: "albums",
  artist: "artists",
  playlist: "playlists",
  show: "shows",
  episode: "episodes",
  audiobook: "audiobooks",
};

/** Narrowed {@link ItemSummary} variant matching a specific {@link EntityType}. */
export type ItemSummaryOf<T extends EntityType> = Extract<ItemSummary, { readonly type: T }>;

/** Structured API error returned when a Spotify `/search` response envelope is malformed. */
export type InvalidSearchResponseError = {
  /** API failure exit code (`3`). */
  readonly exitCode: 3;
  /** Machine-readable error code. */
  readonly code: "API_ERROR";
  /** Human-readable description of the parse failure. */
  readonly message: string;
};

const INVALID_SEARCH_ERROR: InvalidSearchResponseError = {
  exitCode: 3,
  code: "API_ERROR",
  message: "Invalid search response from Spotify",
};

const TrackSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({ name: z.string() }),
});

const AlbumSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
});

const ArtistSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
});

const PlaylistSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.object({ display_name: z.string().nullable().optional(), id: z.string().optional() }).optional(),
});

const ShowSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  publisher: z.string().optional(),
});

const EpisodeSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
});

const AudiobookSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  authors: z.array(z.object({ name: z.string() })).optional(),
});

const SearchBucketSchema = z.object({
  items: z.array(z.unknown()),
});

const SUMMARY_PARSERS: { readonly [K in EntityType]: (raw: unknown) => ItemSummaryOf<K> | undefined } = {
  track(raw) {
    const parsed = TrackSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return {
      type: "track",
      id: parsed.data.id,
      name: parsed.data.name,
      artist: parsed.data.artists.map((artist) => artist.name).join(", "),
      album: parsed.data.album.name,
    };
  },
  album(raw) {
    const parsed = AlbumSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return {
      type: "album",
      id: parsed.data.id,
      name: parsed.data.name,
      artist: parsed.data.artists.map((artist) => artist.name).join(", "),
    };
  },
  artist(raw) {
    const parsed = ArtistSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return { type: "artist", id: parsed.data.id, name: parsed.data.name };
  },
  playlist(raw) {
    const parsed = PlaylistSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return {
      type: "playlist",
      id: parsed.data.id,
      name: parsed.data.name,
      owner: parsed.data.owner?.display_name ?? parsed.data.owner?.id ?? "unknown",
    };
  },
  show(raw) {
    const parsed = ShowSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return {
      type: "show",
      id: parsed.data.id,
      name: parsed.data.name,
      publisher: parsed.data.publisher ?? "unknown",
    };
  },
  episode(raw) {
    const parsed = EpisodeSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return {
      type: "episode",
      id: parsed.data.id,
      name: parsed.data.name,
      show: parsed.data.show?.name ?? "unknown",
    };
  },
  audiobook(raw) {
    const parsed = AudiobookSummaryRaw.safeParse(raw);
    if (!parsed.success) return undefined;
    return {
      type: "audiobook",
      id: parsed.data.id,
      name: parsed.data.name,
      authors: parsed.data.authors?.map((author) => author.name).join(", ") || "unknown",
    };
  },
};

/**
 * Parse a raw Spotify Web API entity object into a normalized {@link ItemSummary} (D5, I2).
 *
 * @param type - Expected Spotify entity type.
 * @param raw - Untrusted JSON payload from Spotify.
 * @returns Normalized {@link ItemSummaryOf} or `undefined` when the payload does not match.
 */
export function parseItemSummary<T extends EntityType>(type: T, raw: unknown): ItemSummaryOf<T> | undefined {
  return SUMMARY_PARSERS[type](raw);
}

/**
 * Extract the first non-null matching {@link ItemSummary} from a raw Spotify `/search` response (D10, I2).
 *
 * @param type - Target entity type bucket to inspect.
 * @param raw - Untrusted JSON payload returned by `GET /search`.
 * @returns The first normalized summary, `undefined` on zero matches, or an {@link InvalidSearchResponseError}.
 */
export function extractTopSearchSummary<T extends EntityType>(
  type: T,
  raw: unknown,
): Result<ItemSummaryOf<T> | undefined, InvalidSearchResponseError> {
  if (typeof raw !== "object" || raw === null) return err(INVALID_SEARCH_ERROR);
  const bucketRaw = Reflect.get(raw, ENTITY_PLURAL_PATH[type]);
  const bucket = SearchBucketSchema.safeParse(bucketRaw);
  if (!bucket.success) return err(INVALID_SEARCH_ERROR);
  for (const candidate of bucket.data.items) {
    if (candidate !== null && candidate !== undefined) {
      const summary = parseItemSummary(type, candidate);
      if (summary === undefined) return err(INVALID_SEARCH_ERROR);
      return ok(summary);
    }
  }
  return ok(undefined);
}
