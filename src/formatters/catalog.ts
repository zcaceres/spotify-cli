/**
 * Catalog, Library, Search, User, and Deprecated `--text` CLI formatters delegating to `src/catalog/format.ts`
 * with raw-payload fallbacks (CL-1..CL-12, D1, D2, D5, D6, D43, I1, I2).
 *
 * @module
 */

import { z } from "zod";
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
} from "../catalog/format.ts";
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
} from "../catalog/nouns.ts";
import {
  artistNames,
  itemsSummary,
  NormalizedItemSummarySchema,
  NormalizedResolvedMatchSchema,
  nonNullRecords,
  numberedList,
  type Rec,
  str,
  trackLine,
} from "./shared.ts";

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

function formatLibraryMutationWithFallback(data: unknown, fallbackVerb: string): string {
  const normalized = parseNormalizedLibraryMutation(data);
  if (normalized !== undefined) {
    return formatLibraryMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, fallbackVerb);
}

function formatNamedEntity<TSchema extends z.ZodTypeAny, TEntity>(
  data: unknown,
  schema: TSchema,
  toEntity: (raw: z.infer<TSchema>) => TEntity,
  formatLines: (entity: TEntity, mode: "text") => readonly string[],
): string {
  const parsed = schema.safeParse(data);
  if (parsed.success) {
    return formatLines(toEntity(parsed.data), "text").join("\n");
  }
  if (typeof data !== "object" || data === null) return str(data);
  return str((data as Rec).name ?? data);
}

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

// ── Search ──

/** Formats `spotify search` via `src/catalog/format.ts` with raw Spotify fallback (CL-1, D1, I1). */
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
  return formatLibraryMutationWithFallback(data, "Saved");
}

/** Formats `spotify album remove` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatAlbumRemove(data: unknown): string {
  return formatLibraryMutationWithFallback(data, "Removed");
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
  return formatLibraryMutationWithFallback(data, "Saved");
}

/** Formats `spotify track remove` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatTrackRemove(data: unknown): string {
  return formatLibraryMutationWithFallback(data, "Removed");
}

/** Formats `spotify track features` via `src/catalog/format.ts` with raw fallback (CL-11, D1, I1). */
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

/** Formats `spotify track recommendations` via `src/catalog/format.ts` with raw fallback (CL-11, D1, I1). */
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

// ── Artists, Shows, Episodes & Audiobooks ──

/** Formats `spotify artist <target>` via `src/catalog/format.ts` (CL-4, D1, D6, I1). */
export function formatArtist(data: unknown): string {
  return formatNamedEntity(data, NormalizedCatalogArtistSchema, toCatalogArtist, formatArtistLines);
}

/** Formats `spotify artist albums` via `src/catalog/format.ts` (CL-4, D1, D6, I1). */
export function formatArtistAlbums(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedCatalogArtistAlbumSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<ArtistAlbum> = toCatalogPage(parsed.data, (a) => a);
    return formatArtistAlbumsLines(page, "text").join("\n");
  }
  return formatRawNamedItems(data, "No albums for artist");
}

/** Formats `spotify show <target>` via `src/catalog/format.ts` (CL-5, D1, D2, I1). */
export function formatShow(data: unknown): string {
  return formatNamedEntity(data, NormalizedCatalogShowSchema, toCatalogShow, formatShowLines);
}

/** Formats `spotify show episodes` via `src/catalog/format.ts` (CL-5, D1, D2, I1). */
export function formatShowEpisodes(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedCatalogEpisodeSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<Episode> = toCatalogPage(parsed.data, toCatalogEpisode);
    return formatShowEpisodesLines(page, "text").join("\n");
  }
  return formatRawNamedItems(data, "No episodes in show");
}

/** Formats `spotify show saved` via `src/catalog/format.ts` (CL-8, D1, D2, I1). */
export function formatSavedShows(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogShowSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogShow));
    return formatSavedShowsLines(page, "text").join("\n");
  }
  return "No saved shows";
}

/** Formats `spotify episode <target>` via `src/catalog/format.ts` (CL-6, D1, D2, I1). */
export function formatEpisode(data: unknown): string {
  return formatNamedEntity(data, NormalizedCatalogEpisodeSchema, toCatalogEpisode, formatEpisodeLines);
}

/** Formats `spotify episode saved` via `src/catalog/format.ts` (CL-8, D1, D2, I1). */
export function formatSavedEpisodes(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogEpisodeSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogEpisode));
    return formatSavedEpisodesLines(page, "text").join("\n");
  }
  return "No saved episodes";
}

/** Formats `spotify audiobook <target>` via `src/catalog/format.ts` (CL-7, D1, D2, I1). */
export function formatAudiobook(data: unknown): string {
  return formatNamedEntity(data, NormalizedCatalogAudiobookSchema, toCatalogAudiobook, formatAudiobookLines);
}

/** Formats `spotify audiobook chapters` via `src/catalog/format.ts` (CL-7, D1, D2, I1). */
export function formatAudiobookChapters(data: unknown): string {
  const parsed = catalogPageSchema(NormalizedChapterSchema).safeParse(data);
  if (parsed.success) {
    const page: CatalogPage<Chapter> = toCatalogPage(parsed.data, (c) => c);
    return formatAudiobookChaptersLines(page, "text").join("\n");
  }
  return formatRawNamedItems(data, "No chapters in audiobook");
}

/** Formats `spotify audiobook saved` via `src/catalog/format.ts` (CL-8, D1, D2, I1). */
export function formatSavedAudiobooks(data: unknown): string {
  const parsed = catalogPageSchema(savedItemSchema(NormalizedCatalogAudiobookSchema)).safeParse(data);
  if (parsed.success) {
    const page = toCatalogPage(parsed.data, (s) => toSavedItem(s, toCatalogAudiobook));
    return formatSavedAudiobooksLines(page, "text").join("\n");
  }
  return "No saved audiobooks";
}

/** Formats `show|episode|audiobook save|remove` via `src/catalog/format.ts` (CL-9, D1, D2, D43, I1). */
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

// ── User & Following ──

/** Formats `spotify me` and `spotify user me` via `src/catalog/format.ts` with raw fallback (CL-10, D1, D6, I1). */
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

/** Formats `spotify top` and `spotify user top` via `src/catalog/format.ts` with raw fallback (CL-10, D1, D6, I1). */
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

/** Formats `spotify following` and `spotify artist following` via `src/catalog/format.ts` with raw fallback (CL-8, D1, D6, I1). */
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
  return formatLibraryMutationWithFallback(data, "Followed");
}

/** Formats `spotify unfollow` and `spotify artist unfollow` via `src/catalog/format.ts` with legacy fallback (CL-9, D1, D43, I1). */
export function formatUnfollow(data: unknown): string {
  return formatLibraryMutationWithFallback(data, "Unfollowed");
}
