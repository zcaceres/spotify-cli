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

// ── Search ──

export function formatSearch(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No results";
  const d = data as Rec;
  const sections: string[] = [];
  for (const key of ["tracks", "albums", "artists", "playlists", "shows", "episodes"]) {
    const section = d[key] as Rec | undefined;
    if (!section) continue;
    const items = section.items as unknown[] | undefined;
    if (!items || items.length === 0) continue;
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

export function formatAlbum(data: unknown): string {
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

export function formatAlbumTracks(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No tracks";
  const d = data as Rec;
  const items = d.items as unknown[] | undefined;
  if (!items || items.length === 0) return "No tracks";
  return numberedList(items, trackLine);
}

export function formatSavedAlbums(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No saved albums";
  const d = data as Rec;
  const items = d.items as unknown[] | undefined;
  if (!items || items.length === 0) return "No saved albums";
  return numberedList(items, (item) => {
    const i = item as Rec;
    const album = (i.album ?? i) as Rec;
    const name = str(album.name);
    const artists = album.artists ? artistNames(album.artists) : "";
    return artists ? `${name} - ${artists}` : name;
  });
}

export function formatAlbumSave(data: unknown): string {
  return itemsSummary(data as Rec, "Saved");
}

export function formatAlbumRemove(data: unknown): string {
  return itemsSummary(data as Rec, "Removed");
}

// ── Tracks ──

export function formatTrack(data: unknown): string {
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  return `Track: ${trackLine(d)}`;
}

export function formatSavedTracks(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No saved tracks";
  const d = data as Rec;
  const items = d.items as unknown[] | undefined;
  if (!items || items.length === 0) return "No saved tracks";
  return numberedList(items, (item) => {
    const i = item as Rec;
    const track = (i.track ?? i) as Rec;
    return trackLine(track);
  });
}

export function formatTrackSave(data: unknown): string {
  return itemsSummary(data as Rec, "Saved");
}

export function formatTrackRemove(data: unknown): string {
  return itemsSummary(data as Rec, "Removed");
}

export function formatAudioFeatures(data: unknown): string {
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

export function formatRecommendations(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No recommendations";
  const d = data as Rec;
  const tracks = d.tracks as unknown[] | undefined;
  if (!tracks || tracks.length === 0) return "No recommendations";
  return numberedList(tracks, trackLine);
}

// ── Playlists ──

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
  if (total) parts.push(`${total} tracks`);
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
  const items = d.items as unknown[] | undefined;
  if (!items || items.length === 0) return "No playlists";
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

export function formatMe(data: unknown): string {
  if (typeof data !== "object" || data === null) return str(data);
  const d = data as Rec;
  const name = str(d.display_name ?? d.id);
  const followers = d.followers ? ` (${(d.followers as Rec).total} followers)` : "";
  return `${name}${followers}`;
}

export function formatTop(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No results";
  const d = data as Rec;
  const items = d.items as unknown[] | undefined;
  if (!items || items.length === 0) return "No results";
  return numberedList(items, (item) => {
    const i = item as Rec;
    if (i.artists) return trackLine(i);
    return str(i.name);
  });
}

export function formatFollowing(data: unknown): string {
  if (typeof data !== "object" || data === null) return "No followed artists";
  const d = data as Rec;
  const artists = d.artists as Rec | undefined;
  const items = (artists?.items ?? d.items) as unknown[] | undefined;
  if (!items || items.length === 0) return "No followed artists";
  return numberedList(items, (item) => str((item as Rec).name));
}

export function formatFollow(data: unknown): string {
  return itemsSummary(data as Rec, "Followed");
}

export function formatUnfollow(data: unknown): string {
  return itemsSummary(data as Rec, "Unfollowed");
}

// ── Auth ──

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

export function formatLogout(): string {
  const result: LogoutResult = { status: "logged_out" };
  return formatLogoutLines(result, "text").join("\n");
}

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
