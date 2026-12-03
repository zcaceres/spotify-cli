/**
 * Per-command text formatters for `--text` output mode.
 *
 * Each formatter receives the data object that `output()` would normally
 * JSON-serialize and returns a human-readable string.
 *
 * @module
 */

import { z } from "zod";
import {
  formatAuthStatus as formatAuthStatusLines,
  formatLogin as formatLoginLines,
  formatLogout as formatLogoutLines,
} from "./auth/format.ts";
import type { AuthStatus, LoginResult, LogoutResult } from "./auth/nouns.ts";
import { formatCacheClearLines, formatCacheStatusLines } from "./cache/format.ts";
import {
  formatAlbumLines,
  formatAlbumTracksLines,
  formatArtistAlbumsLines,
  formatArtistLines,
  formatAudiobookChaptersLines,
  formatAudiobookLines,
  formatAudioFeaturesLines,
  formatEpisodeLines,
  formatFollowedArtistsLines,
  formatLibraryMutationLines,
  formatRecommendationsLines,
  formatSavedAlbumsLines,
  formatSavedAudiobooksLines,
  formatSavedEpisodesLines,
  formatSavedShowsLines,
  formatSavedTracksLines,
  formatSearchResultsLines,
  formatShowEpisodesLines,
  formatShowLines,
  formatTopItemsLines,
  formatTrackLines,
  formatUserProfileLines,
} from "./catalog/format.ts";
import type {
  Album,
  AlbumTrack,
  Artist,
  ArtistAlbum,
  Audiobook,
  AudioFeatures,
  CatalogPage,
  Chapter,
  Episode,
  FollowedArtistsPage,
  LibraryMutationResult,
  Recommendations,
  SavedItem,
  SearchResults,
  Show,
  TopItemsPage,
  Track,
  UserProfile,
} from "./catalog/nouns.ts";
import { VERSION } from "./config.js";
import {
  formatCurrentlyPlaying as formatCurrentlyPlayingLines,
  formatDevices as formatDevicesLines,
  formatPlaybackState as formatPlaybackStateLines,
  formatPlayHistory as formatPlayHistoryLines,
  formatPlayResult as formatPlayResultLines,
  formatQueueAddResult as formatQueueAddResultLines,
  formatQueue as formatQueueLines,
  formatTransportResult as formatTransportResultLines,
} from "./playback/format.ts";
import type {
  CurrentlyPlaying,
  Device,
  PlaybackState,
  PlayHistory,
  PlayResult,
  Queue,
  QueueAddResult,
  RepeatState,
} from "./playback/nouns.ts";
import {
  formatPlaylistCreated as formatPlaylistCreatedLines,
  formatPlaylistItems as formatPlaylistItemsLines,
  formatPlaylist as formatPlaylistLines,
  formatPlaylistList as formatPlaylistListLines,
  formatPlaylistMutation as formatPlaylistMutationLines,
  formatPlaylistUpdated as formatPlaylistUpdatedLines,
} from "./playlists/format.ts";
import type {
  Playlist,
  PlaylistItemsPage,
  PlaylistListPage,
  PlaylistMutationResult,
  PlaylistUpdateResult,
} from "./playlists/nouns.ts";

// ── Helpers ──

/** @internal Shorthand for a loosely-typed record. */
type Rec = Record<string, unknown>;

/**
 * Coerces a value to a display string, treating `null`/`undefined` as `""`.
 * @param v - Any value.
 */
function str(v: unknown): string {
  return v == null ? "" : String(v);
}

/**
 * Formats an array of Spotify artist objects (or a scalar) as comma-separated names.
 * @param artists - The `artists` field from a Spotify API response.
 */
function artistNames(artists: unknown): string {
  if (!Array.isArray(artists)) return str(artists);
  return artists.map((a) => (typeof a === "object" && a !== null ? str((a as Rec).name) : str(a))).join(", ");
}

/**
 * Formats a track-like object as `"Name - Artist1, Artist2"`.
 * @param item - A Spotify track (or similar) object.
 */
function trackLine(item: unknown): string {
  if (typeof item !== "object" || item === null) return str(item);
  const t = item as Rec;
  const name = str(t.name);
  const artists = t.artists ? artistNames(t.artists) : "";
  return artists ? `${name} - ${artists}` : name;
}

/**
 * Renders an array as a 1-indexed numbered list.
 * @param items - Items to list.
 * @param formatter - Converts each item to a display string.
 */
function numberedList(items: unknown[], formatter: (item: unknown) => string): string {
  return items.map((item, i) => `${i + 1}. ${formatter(item)}`).join("\n");
}

function nonNullRecords(items: unknown[] | undefined): Rec[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item): item is Rec => typeof item === "object" && item !== null);
}

/**
 * Produces a summary line for save/remove/follow operations.
 * Prefers resolved item names; falls back to raw IDs.
 * @param data - The output data object.
 * @param verb - Action label (e.g. `"Saved"`, `"Removed"`).
 */
function itemsSummary(data: Rec, verb: string): string {
  const items = data.items as unknown[] | undefined;
  if (items && Array.isArray(items) && items.length > 0) {
    return `${verb}: ${items.map((i) => trackLine(i)).join(", ")}`;
  }
  const ids = data.ids as string[] | undefined;
  if (ids && Array.isArray(ids)) {
    return `${verb}: ${ids.join(", ")}`;
  }
  return verb;
}

// ── Player ──

/** Formats `spotify player state` with full field parity via `src/playback/format.ts` (D1, D28, I1). */
export function formatPlaybackState(data: unknown): string {
  if (typeof data !== "object" || data === null) return "Not playing";
  return formatPlaybackStateLines(data as PlaybackState, "text").join("\n");
}

/** Formats `spotify now` — delegates to `src/playback/format.ts` for full JSON/`--text` parity (D1, D28, I1). */
export function formatNow(data: unknown): string {
  if (typeof data !== "object" || data === null) return "Not playing";
  const d = data as Rec;
  if (d.status === "not_playing") return "Not playing";
  if (d.status === "playing" || d.status === "paused") {
    return formatCurrentlyPlayingLines(data as CurrentlyPlaying, "text").join("\n");
  }
  const item = d.item as Rec | undefined;
  if (!item) return "Not playing";
  return `Now playing: ${trackLine(item)}`;
}

/** Formats `spotify play` via `src/playback/format.ts` (D1, D27, I1). */
export function formatPlay(data: unknown): string {
  if (typeof data === "object" && data !== null && (data as Rec).status === "playing") {
    return formatPlayResultLines(data as PlayResult, "text").join("\n");
  }
  return str(data);
}

/** Formats `spotify pause` via `src/playback/format.ts` (D1, I1). */
export function formatPause(data?: unknown): string {
  const deviceId =
    typeof data === "object" && data !== null ? ((data as Rec).device_id as string | undefined) : undefined;
  return formatTransportResultLines(
    { status: "paused", ...(deviceId !== undefined ? { device_id: deviceId } : {}) },
    "text",
  ).join("\n");
}

/** Formats `spotify next` via `src/playback/format.ts` (D1, I1). */
export function formatNext(data?: unknown): string {
  const deviceId =
    typeof data === "object" && data !== null ? ((data as Rec).device_id as string | undefined) : undefined;
  return formatTransportResultLines(
    { status: "skipped_next", ...(deviceId !== undefined ? { device_id: deviceId } : {}) },
    "text",
  ).join("\n");
}

/** Formats `spotify prev` via `src/playback/format.ts` (D1, I1). */
export function formatPrev(data?: unknown): string {
  const deviceId =
    typeof data === "object" && data !== null ? ((data as Rec).device_id as string | undefined) : undefined;
  return formatTransportResultLines(
    { status: "skipped_previous", ...(deviceId !== undefined ? { device_id: deviceId } : {}) },
    "text",
  ).join("\n");
}

/** Formats `spotify seek` via `src/playback/format.ts` (D1, I1). */
export function formatSeek(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  return formatTransportResultLines(
    {
      status: "seeked",
      position_ms: Number(d.position_ms ?? 0),
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify volume` via `src/playback/format.ts` (D1, I1). */
export function formatVolume(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  return formatTransportResultLines(
    {
      status: "volume_set",
      volume: Number(d.volume ?? 0),
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify shuffle` via `src/playback/format.ts` (D1, I1). */
export function formatShuffle(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  return formatTransportResultLines(
    {
      status: "shuffle_set",
      shuffle: Boolean(d.shuffle),
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify repeat` via `src/playback/format.ts` (D1, I1). */
export function formatRepeat(data: unknown): string {
  const d = data as Rec;
  const deviceId = d.device_id as string | undefined;
  const repeat: RepeatState = d.repeat === "track" || d.repeat === "context" ? d.repeat : "off";
  return formatTransportResultLines(
    {
      status: "repeat_set",
      repeat,
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    },
    "text",
  ).join("\n");
}

const NormalizedTrackSchema = z.object({
  type: z.literal("track"),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.string()),
  album: z.string(),
  duration_ms: z.number(),
});

const NormalizedEpisodeSchema = z.object({
  type: z.literal("episode"),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  show: z.string(),
  duration_ms: z.number(),
});

const NormalizedPlayableItemSchema = z.discriminatedUnion("type", [NormalizedTrackSchema, NormalizedEpisodeSchema]);

const NormalizedQueueSchema = z.object({
  currently_playing: NormalizedPlayableItemSchema.nullable(),
  queue: z.array(NormalizedPlayableItemSchema),
});

const NormalizedPlayHistorySchema = z.object({
  items: z.array(
    z.object({
      played_at: z.string(),
      track: NormalizedTrackSchema,
    }),
  ),
});

function parseNormalizedQueue(data: unknown): Queue | undefined {
  const parsed = NormalizedQueueSchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}

function parseNormalizedPlayHistory(data: unknown): PlayHistory | undefined {
  const parsed = NormalizedPlayHistorySchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}

function rawQueueItemLine(item: unknown): string {
  if (typeof item === "object" && item !== null) {
    const show = Reflect.get(item, "show");
    if (typeof show === "object" && show !== null) {
      const name = str(Reflect.get(item, "name"));
      const showName = str(Reflect.get(show, "name"));
      return showName ? `${name} - ${showName}` : name;
    }
  }
  return trackLine(item);
}

/** Formats `spotify queue` via `src/playback/format.ts` (D1, D2, I1). */
export function formatQueue(data: unknown): string {
  if (typeof data !== "object" || data === null) return "(empty queue)";
  const normalized = parseNormalizedQueue(data);
  if (normalized !== undefined) {
    return formatQueueLines(normalized, "text").join("\n");
  }
  const currently = Reflect.get(data, "currently_playing");
  const queue = Reflect.get(data, "queue");
  const lines: string[] = [];
  if (currently) lines.push(`Now playing: ${rawQueueItemLine(currently)}`);
  if (Array.isArray(queue) && queue.length > 0) {
    lines.push("Queue:");
    lines.push(numberedList(queue, rawQueueItemLine));
  } else {
    lines.push("Queue is empty");
  }
  return lines.join("\n");
}

/** Formats `spotify queue add` via `src/playback/format.ts` (D1, D27, I1). */
export function formatQueueAdd(data: unknown): string {
  const d = data as Rec;
  if (d.status === "added_to_queue" && typeof d.uri === "string") {
    return formatQueueAddResultLines(data as QueueAddResult, "text").join("\n");
  }
  return `Added to queue: ${d.uri}`;
}

/** Formats `spotify devices` via `src/playback/format.ts` (D1, I1). */
export function formatDevices(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No devices";
  const d = data as Rec;
  const devices = (d.devices ?? d) as unknown[];
  if (!Array.isArray(devices) || devices.length === 0) return "No devices";
  return formatDevicesLines(devices as readonly Device[], "text").join("\n");
}

/** Formats `spotify transfer` via `src/playback/format.ts` (D1, I1). */
export function formatTransfer(data: unknown): string {
  const d = data as Rec;
  const play = typeof d.play === "boolean" ? d.play : undefined;
  return formatTransportResultLines(
    {
      status: "transferred",
      device_id: str(d.device_id),
      ...(play !== undefined ? { play } : {}),
    },
    "text",
  ).join("\n");
}

/** Formats `spotify recent` via `src/playback/format.ts` (D1, I1). */
export function formatRecent(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No recent tracks";
  const normalized = parseNormalizedPlayHistory(data);
  if (normalized !== undefined) {
    return formatPlayHistoryLines(normalized, "text").join("\n");
  }
  const items = Reflect.get(data, "items");
  if (!Array.isArray(items) || items.length === 0) return "No recent tracks";
  return numberedList(items, (item) => {
    const track = typeof item === "object" && item !== null ? (Reflect.get(item, "track") ?? item) : item;
    return trackLine(track);
  });
}

// ── Shared Entity Schemas ──

const NormalizedItemSummarySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("track"), id: z.string(), name: z.string(), artist: z.string(), album: z.string() }),
  z.object({ type: z.literal("episode"), id: z.string(), name: z.string(), show: z.string() }),
  z.object({ type: z.literal("album"), id: z.string(), name: z.string(), artist: z.string() }),
  z.object({ type: z.literal("artist"), id: z.string(), name: z.string() }),
  z.object({ type: z.literal("playlist"), id: z.string(), name: z.string(), owner: z.string() }),
  z.object({ type: z.literal("show"), id: z.string(), name: z.string(), publisher: z.string() }),
  z.object({ type: z.literal("audiobook"), id: z.string(), name: z.string(), authors: z.string() }),
]);

const NormalizedResolvedMatchSchema = z.object({
  query: z.string(),
  match: NormalizedItemSummarySchema,
});

// ── Catalog & Library Schemas (CL-1..CL-12, D1, D5, D40-D45, I1) ──

const CatalogSearchTypeSchema = z.enum(["track", "album", "artist", "playlist", "show", "episode", "audiobook"]);

const NormalizedCatalogTrackSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.string()),
  album: z.string(),
  duration_ms: z.number(),
  explicit: z.boolean(),
  track_number: z.number().optional(),
  disc_number: z.number().optional(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedCatalogAlbumSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.string()),
  album_type: z.string(),
  release_date: z.string(),
  total_tracks: z.number(),
  label: z.string().optional(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedCatalogAlbumTrackSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.string()),
  duration_ms: z.number(),
  track_number: z.number(),
  disc_number: z.number(),
  explicit: z.boolean(),
});

const NormalizedCatalogArtistSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  genres: z.array(z.string()),
  followers: z.number(),
  popularity: z.number().optional(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedCatalogArtistAlbumSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.string()),
  album_type: z.string(),
  release_date: z.string(),
  total_tracks: z.number(),
});

const NormalizedCatalogShowSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  publisher: z.string(),
  description: z.string(),
  total_episodes: z.number(),
  explicit: z.boolean(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedCatalogEpisodeSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  show: z.string().optional(),
  description: z.string(),
  duration_ms: z.number(),
  release_date: z.string(),
  explicit: z.boolean(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedCatalogAudiobookSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  authors: z.array(z.string()),
  narrators: z.array(z.string()),
  publisher: z.string(),
  description: z.string(),
  total_chapters: z.number(),
  explicit: z.boolean(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedChapterSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  chapter_number: z.number(),
  description: z.string(),
  duration_ms: z.number(),
  release_date: z.string(),
  explicit: z.boolean(),
});

function catalogPageSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    total: z.number(),
    limit: z.number(),
    offset: z.number(),
    searched: z.array(NormalizedResolvedMatchSchema).optional(),
  });
}

function savedItemSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    added_at: z.string().optional(),
    item: itemSchema,
  });
}

const NormalizedSearchResultsSchema = z.object({
  query: z.string(),
  types: z.array(CatalogSearchTypeSchema),
  tracks: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      artists: z.array(z.string()),
      album: z.string(),
      duration_ms: z.number(),
    }),
  ).optional(),
  albums: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      artists: z.array(z.string()),
      release_date: z.string(),
      total_tracks: z.number(),
    }),
  ).optional(),
  artists: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      genres: z.array(z.string()),
      followers: z.number(),
    }),
  ).optional(),
  playlists: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      owner: z.string(),
      total: z.number(),
    }),
  ).optional(),
  shows: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      publisher: z.string(),
      total_episodes: z.number(),
    }),
  ).optional(),
  episodes: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      show: z.string(),
      duration_ms: z.number(),
      release_date: z.string(),
    }),
  ).optional(),
  audiobooks: catalogPageSchema(
    z.object({
      id: z.string(),
      uri: z.string(),
      name: z.string(),
      authors: z.array(z.string()),
      total_chapters: z.number(),
    }),
  ).optional(),
});

const NormalizedFollowedArtistsPageSchema = z.object({
  items: z.array(NormalizedCatalogArtistSchema),
  total: z.number(),
  limit: z.number(),
  after: z.string().optional(),
});

const NormalizedLibraryMutationSchema = z.object({
  status: z.enum(["saved", "removed", "followed", "unfollowed"]),
  uris: z.array(z.string()),
  ids: z.array(z.string()),
  items: z.array(NormalizedItemSummarySchema).optional(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedUserProfileSchema = z.object({
  id: z.string(),
  uri: z.string(),
  display_name: z.string(),
  email: z.string().optional(),
  country: z.string().optional(),
  product: z.string().optional(),
  followers: z.number(),
});

const NormalizedTopItemsPageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("tracks"),
    items: z.array(NormalizedCatalogTrackSchema),
    total: z.number(),
    limit: z.number(),
    offset: z.number(),
  }),
  z.object({
    type: z.literal("artists"),
    items: z.array(NormalizedCatalogArtistSchema),
    total: z.number(),
    limit: z.number(),
    offset: z.number(),
  }),
]);

const NormalizedAudioFeaturesSchema = z.object({
  id: z.string(),
  uri: z.string(),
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
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedRecommendationsSchema = z.object({
  tracks: z.array(NormalizedCatalogTrackSchema),
});

function toCatalogTrack(raw: z.infer<typeof NormalizedCatalogTrackSchema>): Track {
  const { track_number, disc_number, searched, ...base } = raw;
  return {
    ...base,
    ...(track_number !== undefined ? { track_number } : {}),
    ...(disc_number !== undefined ? { disc_number } : {}),
    ...(searched !== undefined ? { searched } : {}),
  };
}

function toCatalogAlbum(raw: z.infer<typeof NormalizedCatalogAlbumSchema>): Album {
  const { label, searched, ...base } = raw;
  return {
    ...base,
    ...(label !== undefined ? { label } : {}),
    ...(searched !== undefined ? { searched } : {}),
  };
}

function toCatalogArtist(raw: z.infer<typeof NormalizedCatalogArtistSchema>): Artist {
  const { popularity, searched, ...base } = raw;
  return {
    ...base,
    ...(popularity !== undefined ? { popularity } : {}),
    ...(searched !== undefined ? { searched } : {}),
  };
}

function toCatalogShow(raw: z.infer<typeof NormalizedCatalogShowSchema>): Show {
  const { searched, ...base } = raw;
  return searched !== undefined ? { ...base, searched } : base;
}

function toCatalogEpisode(raw: z.infer<typeof NormalizedCatalogEpisodeSchema>): Episode {
  const { show, searched, ...base } = raw;
  return {
    ...base,
    ...(show !== undefined ? { show } : {}),
    ...(searched !== undefined ? { searched } : {}),
  };
}

function toCatalogAudiobook(raw: z.infer<typeof NormalizedCatalogAudiobookSchema>): Audiobook {
  const { searched, ...base } = raw;
  return searched !== undefined ? { ...base, searched } : base;
}

function toCatalogPage<TIn, TOut>(
  raw: {
    items: TIn[];
    total: number;
    limit: number;
    offset: number;
    searched?: z.infer<typeof NormalizedResolvedMatchSchema>[] | undefined;
  },
  mapItem: (item: TIn) => TOut,
): CatalogPage<TOut> {
  return {
    items: raw.items.map(mapItem),
    total: raw.total,
    limit: raw.limit,
    offset: raw.offset,
    ...(raw.searched !== undefined ? { searched: raw.searched } : {}),
  };
}

function toSavedItem<TIn, TOut>(
  raw: { added_at?: string | undefined; item: TIn },
  mapItem: (item: TIn) => TOut,
): SavedItem<TOut> {
  return {
    ...(raw.added_at !== undefined ? { added_at: raw.added_at } : {}),
    item: mapItem(raw.item),
  };
}

function parseNormalizedSearchResults(data: unknown): SearchResults | undefined {
  const parsed = NormalizedSearchResultsSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const v = parsed.data;
  return {
    query: v.query,
    types: v.types,
    ...(v.tracks !== undefined ? { tracks: toCatalogPage(v.tracks, (i) => i) } : {}),
    ...(v.albums !== undefined ? { albums: toCatalogPage(v.albums, (i) => i) } : {}),
    ...(v.artists !== undefined ? { artists: toCatalogPage(v.artists, (i) => i) } : {}),
    ...(v.playlists !== undefined ? { playlists: toCatalogPage(v.playlists, (i) => i) } : {}),
    ...(v.shows !== undefined ? { shows: toCatalogPage(v.shows, (i) => i) } : {}),
    ...(v.episodes !== undefined ? { episodes: toCatalogPage(v.episodes, (i) => i) } : {}),
    ...(v.audiobooks !== undefined ? { audiobooks: toCatalogPage(v.audiobooks, (i) => i) } : {}),
  };
}

function parseNormalizedLibraryMutation(data: unknown): LibraryMutationResult | undefined {
  const parsed = NormalizedLibraryMutationSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const { items, searched, ...base } = parsed.data;
  return {
    ...base,
    ...(items !== undefined ? { items } : {}),
    ...(searched !== undefined ? { searched } : {}),
  };
}

// ── Search ──

/** Formats `spotify search` via `src/catalog/format.ts` with raw Spotify fallback (CL-1, D1, D45, I1). */
export function formatSearch(data: unknown): string {
  const normalized = parseNormalizedSearchResults(data);
  if (normalized !== undefined) {
    return formatSearchResultsLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No results";
  const d = data as Rec;
  const sections: string[] = [];
  for (const key of ["tracks", "albums", "artists", "playlists", "shows", "episodes", "audiobooks"]) {
    const section = d[key] as Rec | undefined;
    if (!section) continue;
    const items = nonNullRecords(section.items as unknown[] | undefined);
    if (items.length === 0) continue;
    const label = key.charAt(0).toUpperCase() + key.slice(1);
    sections.push(`${label}:`);
    sections.push(
      numberedList(items, (item) => {
        const i = item as Rec;
        const name = str(i.name);
        const artists = i.artists ? ` - ${artistNames(i.artists)}` : "";
        const type = i.type ? ` (${i.type})` : "";
        return `${name}${artists}${type}`;
      }),
    );
  }
  return sections.length > 0 ? sections.join("\n") : "No results";
}

// ── Albums ──

/** Formats `spotify album <target>` via `src/catalog/format.ts` with raw Spotify fallback (CL-3, D1, I1). */
export function formatAlbum(data: unknown): string {
  const parsed = NormalizedCatalogAlbumSchema.safeParse(data);
  if (parsed.success) {
    return formatAlbumLines(toCatalogAlbum(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const name = str(d.name);
  const artists = d.artists ? artistNames(d.artists) : "";
  const year = d.release_date ? str(d.release_date).slice(0, 4) : "";
  const total = d.total_tracks ? `${d.total_tracks} tracks` : "";
  const parts = [`Album: ${name}`];
  if (artists) parts[0] += ` by ${artists}`;
  if (year) parts[0] += ` (${year})`;
  if (total) parts.push(total);
  return parts.join("\n");
}

/** Formats `spotify album tracks` via `src/catalog/format.ts` with raw Spotify fallback (CL-3, D1, I1). */
export function formatAlbumTracks(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedCatalogAlbumTrackSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<AlbumTrack> = toCatalogPage(parsed.data, (t) => t);
    return formatAlbumTracksLines(page, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No tracks";
  const d = data as Rec;
  const items = nonNullRecords(d.items as unknown[] | undefined);
  if (items.length === 0) return "No tracks";
  return numberedList(items, trackLine);
}

/** Formats `spotify album saved` via `src/catalog/format.ts` with raw Spotify fallback (CL-8, D1, I1). */
export function formatSavedAlbums(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogAlbumSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogAlbum));
    return formatSavedAlbumsLines(page, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No saved albums";
  const d = data as Rec;
  const items = nonNullRecords(d.items as unknown[] | undefined);
  if (items.length === 0) return "No saved albums";
  return numberedList(items, (item) => {
    const i = item as Rec;
    const album = (typeof i.album === "object" && i.album !== null ? i.album : i) as Rec;
    const name = str(album.name);
    const artists = album.artists ? artistNames(album.artists) : "";
    return artists ? `${name} - ${artists}` : name;
  });
}

/** Formats `spotify album save` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatAlbumSave(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Saved");
}

/** Formats `spotify album remove` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatAlbumRemove(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Removed");
}

// ── Tracks ──

/** Formats `spotify track <target>` and `spotify track find` via `src/catalog/format.ts` (CL-2, D1, I1). */
export function formatTrack(data: unknown): string {
  const parsed = NormalizedCatalogTrackSchema.safeParse(data);
  if (parsed.success) {
    return formatTrackLines(toCatalogTrack(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  return `Track: ${trackLine(d)}`;
}

/** Formats `spotify track saved` via `src/catalog/format.ts` with raw Spotify fallback (CL-8, D1, I1). */
export function formatSavedTracks(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogTrackSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogTrack));
    return formatSavedTracksLines(page, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No saved tracks";
  const d = data as Rec;
  const items = nonNullRecords(d.items as unknown[] | undefined);
  if (items.length === 0) return "No saved tracks";
  return numberedList(items, (item) => {
    const i = item as Rec;
    const track = (typeof i.track === "object" && i.track !== null ? i.track : i) as Rec;
    return trackLine(track);
  });
}

/** Formats `spotify track save` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatTrackSave(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Saved");
}

/** Formats `spotify track remove` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatTrackRemove(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Removed");
}

/** Formats `spotify track features` via `src/catalog/format.ts` with raw fallback (CL-11, D1, D45, I1). */
export function formatAudioFeatures(data: unknown): string {
  const parsed = NormalizedAudioFeaturesSchema.safeParse(data);
  if (parsed.success) {
    const { searched, ...base } = parsed.data;
    const features: AudioFeatures = searched !== undefined ? { ...base, searched } : base;
    return formatAudioFeaturesLines(features, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const keys = [
    "danceability",
    "energy",
    "tempo",
    "valence",
    "acousticness",
    "instrumentalness",
    "liveness",
    "speechiness",
    "loudness",
    "key",
    "mode",
    "time_signature",
  ];
  const lines: string[] = [];
  for (const k of keys) {
    if (k in d) lines.push(`${k}: ${d[k]}`);
  }
  return lines.length > 0 ? lines.join("\n") : str(data);
}

/** Formats `spotify track recommendations` via `src/catalog/format.ts` with raw fallback (CL-11, D1, D45, I1). */
export function formatRecommendations(data: unknown): string {
  const parsed = NormalizedRecommendationsSchema.safeParse(data);
  if (parsed.success) {
    const recs: Recommendations = { tracks: parsed.data.tracks.map(toCatalogTrack) };
    return formatRecommendationsLines(recs, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No recommendations";
  const d = data as Rec;
  const tracks = d.tracks as unknown[] | undefined;
  if (!tracks || tracks.length === 0) return "No recommendations";
  return numberedList(tracks, trackLine);
}

// ── Artists, Shows, Episodes & Audiobooks (CL-4..CL-9, D40-D45) ──

function formatRawNamedItems(data: unknown, emptyMessage: string): string {
  if (typeof data !== "object" || data === null) return emptyMessage;
  const rawItems = Reflect.get(data, "items");
  if (!Array.isArray(rawItems)) return emptyMessage;
  const items = rawItems.filter((item) => item !== null && item !== undefined);
  if (items.length === 0) return emptyMessage;
  return numberedList(items, (item) =>
    typeof item === "object" && item !== null ? str(Reflect.get(item, "name")) : str(item),
  );
}

/** Formats `spotify artist <target>` via `src/catalog/format.ts` (CL-4, D1, D41, I1). */
export function formatArtist(data: unknown): string {
  const parsed = NormalizedCatalogArtistSchema.safeParse(data);
  if (parsed.success) {
    return formatArtistLines(toCatalogArtist(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  return str((data as Rec).name ?? data);
}

/** Formats `spotify artist albums` via `src/catalog/format.ts` (CL-4, D1, D41, I1). */
export function formatArtistAlbums(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedCatalogArtistAlbumSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<ArtistAlbum> = toCatalogPage(parsed.data, (a) => a);
    return formatArtistAlbumsLines(page, "text").join("\n");
  }
  return formatRawNamedItems(data, "No albums for artist");
}

/** Formats `spotify show <target>` via `src/catalog/format.ts` (CL-5, D1, D40, I1). */
export function formatShow(data: unknown): string {
  const parsed = NormalizedCatalogShowSchema.safeParse(data);
  if (parsed.success) {
    return formatShowLines(toCatalogShow(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  return str((data as Rec).name ?? data);
}

/** Formats `spotify show episodes` via `src/catalog/format.ts` (CL-5, D1, D40, I1). */
export function formatShowEpisodes(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedCatalogEpisodeSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<Episode> = toCatalogPage(parsed.data, toCatalogEpisode);
    return formatShowEpisodesLines(page, "text").join("\n");
  }
  return formatRawNamedItems(data, "No episodes in show");
}

/** Formats `spotify show saved` via `src/catalog/format.ts` (CL-8, D1, D40, I1). */
export function formatSavedShows(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogShowSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogShow));
    return formatSavedShowsLines(page, "text").join("\n");
  }
  return "No saved shows";
}

/** Formats `spotify episode <target>` via `src/catalog/format.ts` (CL-6, D1, D40, I1). */
export function formatEpisode(data: unknown): string {
  const parsed = NormalizedCatalogEpisodeSchema.safeParse(data);
  if (parsed.success) {
    return formatEpisodeLines(toCatalogEpisode(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  return str((data as Rec).name ?? data);
}

/** Formats `spotify episode saved` via `src/catalog/format.ts` (CL-8, D1, D40, I1). */
export function formatSavedEpisodes(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogEpisodeSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogEpisode));
    return formatSavedEpisodesLines(page, "text").join("\n");
  }
  return "No saved episodes";
}

/** Formats `spotify audiobook <target>` via `src/catalog/format.ts` (CL-7, D1, D40, I1). */
export function formatAudiobook(data: unknown): string {
  const parsed = NormalizedCatalogAudiobookSchema.safeParse(data);
  if (parsed.success) {
    return formatAudiobookLines(toCatalogAudiobook(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  return str((data as Rec).name ?? data);
}

/** Formats `spotify audiobook chapters` via `src/catalog/format.ts` (CL-7, D1, D40, D45, I1). */
export function formatAudiobookChapters(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedChapterSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<Chapter> = toCatalogPage(parsed.data, (c) => c);
    return formatAudiobookChaptersLines(page, "text").join("\n");
  }
  return formatRawNamedItems(data, "No chapters in audiobook");
}

/** Formats `spotify audiobook saved` via `src/catalog/format.ts` (CL-8, D1, D40, I1). */
export function formatSavedAudiobooks(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogAudiobookSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogAudiobook));
    return formatSavedAudiobooksLines(page, "text").join("\n");
  }
  return "No saved audiobooks";
}

/** Formats `show|episode|audiobook save|remove` via `src/catalog/format.ts` (CL-9, D1, D40, D43, I1). */
export function formatLibraryMutation(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const label = d.status === "removed" ? "Removed" : "Saved";
  return itemsSummary(d, label);
}

// ── Playlists ──

const NormalizedPlaylistSummarySchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  description: z.string(),
  owner: z.string(),
  public: z.boolean().nullable(),
  collaborative: z.boolean(),
  total: z.number(),
  snapshot_id: z.string(),
});

const NormalizedPlaylistSchema = NormalizedPlaylistSummarySchema.extend({
  followers: z.number(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedPlaylistListPageSchema = z.object({
  items: z.array(NormalizedPlaylistSummarySchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

const NormalizedPlaylistItemEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("track"),
    id: z.string(),
    uri: z.string(),
    name: z.string(),
    artists: z.array(z.string()),
    album: z.string(),
    duration_ms: z.number(),
  }),
  z.object({
    kind: z.literal("episode"),
    id: z.string(),
    uri: z.string(),
    name: z.string(),
    show: z.string(),
    duration_ms: z.number(),
  }),
  z.object({
    kind: z.literal("local"),
    uri: z.string(),
    name: z.string(),
    artists: z.array(z.string()),
    album: z.string(),
    duration_ms: z.number(),
  }),
  z.object({ kind: z.literal("unavailable") }),
]);

const NormalizedPlaylistItemsPageSchema = z.object({
  items: z.array(
    z.object({
      position: z.number(),
      added_at: z.string().nullable(),
      added_by: z.string().nullable(),
      is_local: z.boolean(),
      entry: NormalizedPlaylistItemEntrySchema,
    }),
  ),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
  searched: z.array(NormalizedResolvedMatchSchema).optional(),
});

const NormalizedPlaylistMutationSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.enum(["added", "replaced", "removed"]),
    snapshot_id: z.string(),
    uris: z.array(z.string()),
    items: z.array(NormalizedItemSummarySchema).optional(),
    searched: z.array(NormalizedResolvedMatchSchema).optional(),
  }),
  z.object({
    status: z.literal("cleared"),
    snapshot_id: z.string(),
  }),
]);

const NormalizedPlaylistUpdateSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  description: z.string().optional(),
  public: z.boolean().optional(),
  collaborative: z.boolean().optional(),
});

function parseNormalizedPlaylist(data: unknown): Playlist | undefined {
  const parsed = NormalizedPlaylistSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const { searched, ...base } = parsed.data;
  return searched !== undefined ? { ...base, searched } : base;
}

function parseNormalizedPlaylistList(data: unknown): PlaylistListPage | undefined {
  const parsed = NormalizedPlaylistListPageSchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}

function parseNormalizedPlaylistItems(data: unknown): PlaylistItemsPage | undefined {
  const parsed = NormalizedPlaylistItemsPageSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const { searched, ...base } = parsed.data;
  return searched !== undefined ? { ...base, searched } : base;
}

function parseNormalizedPlaylistMutation(data: unknown): PlaylistMutationResult | undefined {
  const parsed = NormalizedPlaylistMutationSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const value = parsed.data;
  if (value.status === "cleared") return value;
  const { items, searched, ...base } = value;
  return {
    ...base,
    ...(items !== undefined ? { items } : {}),
    ...(searched !== undefined ? { searched } : {}),
  };
}

function parseNormalizedPlaylistUpdate(data: unknown): PlaylistUpdateResult | undefined {
  const parsed = NormalizedPlaylistUpdateSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const { id, name, description, public: isPublic, collaborative } = parsed.data;
  return {
    id,
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(isPublic !== undefined ? { public: isPublic } : {}),
    ...(collaborative !== undefined ? { collaborative } : {}),
  };
}

/** Formats `spotify playlist <target>` via `src/playlists/format.ts` (D1, I1). */
export function formatPlaylist(data: unknown): string {
  const normalized = parseNormalizedPlaylist(data);
  if (normalized !== undefined) {
    return formatPlaylistLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const name = str(d.name);
  const owner = d.owner ? str((d.owner as Rec).display_name ?? (d.owner as Rec).id) : "";
  const countObj = (d.items ?? d.tracks) as Rec | undefined;
  const total = countObj?.total !== undefined ? str(countObj.total) : "";
  const parts = [`Playlist: ${name}`];
  if (owner) parts[0] += ` by ${owner}`;
  if (total) parts.push(`${total} items`);
  return parts.join("\n");
}

/** Formats `spotify playlist list` via `src/playlists/format.ts` (D1, I1). */
export function formatPlaylists(data: unknown): string {
  const normalized = parseNormalizedPlaylistList(data);
  if (normalized !== undefined) {
    return formatPlaylistListLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No playlists";
  const d = data as Rec;
  const items = nonNullRecords(d.items as unknown[] | undefined);
  if (items.length === 0) return "No playlists";
  return numberedList(items, (item) => {
    const i = item as Rec;
    return str(i.name);
  });
}

/** Formats `spotify playlist items` via `src/playlists/format.ts` (D1, D6, D32, I1). */
export function formatPlaylistItems(data: unknown): string {
  const normalized = parseNormalizedPlaylistItems(data);
  if (normalized !== undefined) {
    return formatPlaylistItemsLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No items in playlist";
  const d = data as Rec;
  const items = d.items as unknown[] | undefined;
  if (!items || items.length === 0) return "No items in playlist";
  return numberedList(items, (item) => {
    if (typeof item !== "object" || item === null) return "(unavailable)";
    const i = item as Rec;
    const track = "track" in i || "item" in i ? (i.track ?? i.item) : i;
    if (track === null || track === undefined) return "(unavailable)";
    return rawQueueItemLine(track);
  });
}

/** Formats `spotify playlist add` via `src/playlists/format.ts` (D1, D12, I1). */
export function formatPlaylistAdd(data: unknown): string {
  const normalized = parseNormalizedPlaylistMutation(data);
  if (normalized !== undefined) {
    return formatPlaylistMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Added to playlist");
}

/** Formats `spotify playlist replace` via `src/playlists/format.ts` (D1, D3, D35, I1). */
export function formatPlaylistReplace(data: unknown): string {
  const normalized = parseNormalizedPlaylistMutation(data);
  if (normalized !== undefined) {
    return formatPlaylistMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Replaced playlist items");
}

/** Formats `spotify playlist remove` via `src/playlists/format.ts` (D1, D12, I1). */
export function formatPlaylistRemove(data: unknown): string {
  const normalized = parseNormalizedPlaylistMutation(data);
  if (normalized !== undefined) {
    return formatPlaylistMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Removed from playlist");
}

/** Formats `spotify playlist create` via `src/playlists/format.ts` (D1, D37, I1). */
export function formatPlaylistCreate(data: unknown): string {
  const normalized = parseNormalizedPlaylist(data);
  if (normalized !== undefined) {
    return formatPlaylistCreatedLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "Playlist created";
  const d = data as Rec;
  return `Created playlist: ${d.name}`;
}

/** Formats `spotify playlist update` via `src/playlists/format.ts` (D1, D37, I1). */
export function formatPlaylistUpdate(data: unknown): string {
  const normalized = parseNormalizedPlaylistUpdate(data);
  if (normalized !== undefined) {
    return formatPlaylistUpdatedLines(normalized, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "Playlist updated";
  const d = data as Rec;
  const id = str(d.id);
  return `Updated playlist ${id}`;
}

// ── User ──

/** Formats `spotify me` and `spotify user me` via `src/catalog/format.ts` with raw fallback (CL-10, D1, D41, I1). */
export function formatMe(data: unknown): string {
  const parsed = NormalizedUserProfileSchema.safeParse(data);
  if (parsed.success) {
    const { email, country, product, ...base } = parsed.data;
    const profile: UserProfile = {
      ...base,
      ...(email !== undefined ? { email } : {}),
      ...(country !== undefined ? { country } : {}),
      ...(product !== undefined ? { product } : {}),
    };
    return formatUserProfileLines(profile, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const name = str(d.display_name ?? d.id);
  const followers = d.followers ? ` (${(d.followers as Rec).total} followers)` : "";
  return `${name}${followers}`;
}

/** Formats `spotify top` and `spotify user top` via `src/catalog/format.ts` with raw fallback (CL-10, D1, D41, I1). */
export function formatTop(data: unknown): string {
  const parsed = NormalizedTopItemsPageSchema.safeParse(data);
  if (parsed.success) {
    const value = parsed.data;
    const page: TopItemsPage =
      value.type === "tracks"
        ? { ...value, items: value.items.map(toCatalogTrack) }
        : { ...value, items: value.items.map(toCatalogArtist) };
    return formatTopItemsLines(page, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No results";
  const d = data as Rec;
  const items = nonNullRecords(d.items as unknown[] | undefined);
  if (items.length === 0) return "No results";
  return numberedList(items, (item) => {
    const i = item as Rec;
    if (i.artists) return trackLine(i);
    return str(i.name);
  });
}

/** Formats `spotify following` and `spotify artist following` via `src/catalog/format.ts` with raw fallback (CL-8, D1, D41, I1). */
export function formatFollowing(data: unknown): string {
  const parsed = NormalizedFollowedArtistsPageSchema.safeParse(data);
  if (parsed.success) {
    const { after, items, total, limit } = parsed.data;
    const page: FollowedArtistsPage = {
      items: items.map(toCatalogArtist),
      total,
      limit,
      ...(after !== undefined ? { after } : {}),
    };
    return formatFollowedArtistsLines(page, "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return "No followed artists";
  const d = data as Rec;
  const artists = d.artists as Rec | undefined;
  const items = nonNullRecords((artists?.items ?? d.items) as unknown[] | undefined);
  if (items.length === 0) return "No followed artists";
  return numberedList(items, (item) => str((item as Rec).name));
}

/** Formats `spotify follow` and `spotify artist follow` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatFollow(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Followed");
}

/** Formats `spotify unfollow` and `spotify artist unfollow` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatUnfollow(data: unknown): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, "Unfollowed");
}

// ── Auth ──

/**
 * Formats an `auth login` result for `--text` output (D1, D14).
 *
 * @param data - Normalized {@link LoginResult} payload from `auth login`.
 * @returns Human-readable login confirmation text.
 */
export function formatLogin(data: unknown): string {
  if (typeof data === "object" && data !== null && (data as Rec).status === "logged_in") {
    const d = data as Rec;
    const scope = Array.isArray(d.scope)
      ? d.scope.map((s) => String(s))
      : typeof d.scope === "string"
        ? d.scope.split(/\s+/).filter((s) => s.length > 0)
        : [];
    const result: LoginResult = {
      status: "logged_in",
      expires_at: typeof d.expires_at === "number" ? d.expires_at : 0,
      scope,
    };
    return formatLoginLines(result, "text").join("\n");
  }
  return str(data);
}

/**
 * Formats an `auth logout` result for `--text` output (D1, D14).
 *
 * @returns Human-readable logout confirmation text.
 */
export function formatLogout(): string {
  const result: LogoutResult = { status: "logged_out" };
  return formatLogoutLines(result, "text").join("\n");
}

/**
 * Formats an `auth status` result for `--text` output (D1, D14).
 *
 * @param data - Normalized {@link AuthStatus} payload from `auth status`.
 * @returns Human-readable authentication status text.
 */
export function formatAuthStatus(data: unknown): string {
  if (typeof data !== "object" || data === null) {
    return formatAuthStatusLines({ status: "not_logged_in" }, "text").join("\n");
  }
  const d = data as Rec;
  let status: AuthStatus;
  if (d.status === "corrupted") {
    status = { status: "corrupted", error: "TOKEN_CORRUPTED" };
  } else if (d.status === "valid" || d.status === "expired") {
    const scope = Array.isArray(d.scope) ? d.scope.map((s) => String(s)) : [];
    status = {
      status: d.status,
      expires_at: typeof d.expires_at === "number" ? d.expires_at : 0,
      scope,
    };
  } else {
    status = { status: "not_logged_in" };
  }
  return formatAuthStatusLines(status, "text").join("\n");
}

// ── Metadata Cache ──

const NormalizedCacheStatusSchema = z.object({
  status: z.enum(["ready", "empty", "corrupted"]),
  entries: z.number(),
  expired_entries: z.number(),
  max_entries: z.number(),
  ttl_days: z.number(),
  path: z.string(),
});

const NormalizedCacheClearSchema = z.object({
  status: z.literal("cleared"),
  cleared_entries: z.number(),
});

/** Formats `spotify cache status` via `src/cache/format.ts` with JSON/`--text` parity (CA-3, D1, D47, D49, I1). */
export function formatCacheStatus(data: unknown): string {
  const parsed = NormalizedCacheStatusSchema.safeParse(data);
  if (parsed.success) {
    return formatCacheStatusLines(parsed.data, "text").join("\n");
  }
  return str(data);
}

/** Formats `spotify cache clear` via `src/cache/format.ts` with JSON/`--text` parity (CA-4, D1, D8, D48, I1). */
export function formatCacheClear(data: unknown): string {
  const parsed = NormalizedCacheClearSchema.safeParse(data);
  if (parsed.success) {
    return formatCacheClearLines(parsed.data, "text").join("\n");
  }
  return str(data);
}

// ── Help / Version ──

export function formatHelp(data: unknown): string {
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const lines: string[] = [];
  if (d.usage) lines.push(`Usage: ${d.usage}`);
  const cmds = d.commands as Rec | undefined;
  if (cmds) {
    lines.push("");
    lines.push("Commands:");
    const entries = Object.entries(cmds);
    const maxLen = Math.max(...entries.map(([k]) => k.length));
    for (const [name, desc] of entries) {
      lines.push(`  ${name.padEnd(maxLen + 2)}${desc}`);
    }
  }
  return lines.join("\n");
}

export function formatVersion(data: unknown): string {
  if (typeof data === "object" && data !== null && (data as Rec).version) {
    return `spotify-cli v${(data as Rec).version}`;
  }
  return `spotify-cli v${VERSION}`;
}

export function formatCommandHelp(data: unknown): string {
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const lines: string[] = [];
  if (d.command) lines.push(str(d.command));
  if (d.description) lines.push(`  ${d.description}`);
  if (d.usage) lines.push(`  Usage: ${d.usage}`);
  const subs = d.subcommands as Rec | undefined;
  if (subs) {
    lines.push("  Subcommands:");
    for (const [name, desc] of Object.entries(subs)) {
      lines.push(`    ${name} - ${desc}`);
    }
  }
  return lines.join("\n");
}
