/**
 * Playlist `--text` CLI formatters delegating to `src/playlists/format.ts` with raw-payload fallbacks (D1, D5, I1, I2).
 *
 * @module
 */

import { z } from "zod";
import {
  formatPlaylistCreated as formatPlaylistCreatedLines,
  formatPlaylistItems as formatPlaylistItemsLines,
  formatPlaylist as formatPlaylistLines,
  formatPlaylistList as formatPlaylistListLines,
  formatPlaylistMutation as formatPlaylistMutationLines,
  formatPlaylistUpdated as formatPlaylistUpdatedLines,
} from "../playlists/format.ts";
import type {
  Playlist,
  PlaylistItemsPage,
  PlaylistListPage,
  PlaylistMutationResult,
  PlaylistUpdateResult,
} from "../playlists/nouns.ts";
import {
  itemsSummary,
  NormalizedItemSummarySchema,
  NormalizedResolvedMatchSchema,
  nonNullRecords,
  numberedList,
  type Rec,
  rawQueueItemLine,
  str,
} from "./shared.ts";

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

function formatPlaylistMutationWithFallback(data: unknown, fallbackVerb: string): string {
  const normalized = parseNormalizedPlaylistMutation(data);
  if (normalized !== undefined) {
    return formatPlaylistMutationLines(normalized, "text").join("\n");
  }
  return itemsSummary(data as Rec, fallbackVerb);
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
  return formatPlaylistMutationWithFallback(data, "Added to playlist");
}

/** Formats `spotify playlist replace` via `src/playlists/format.ts` (D1, D3, D36, I1). */
export function formatPlaylistReplace(data: unknown): string {
  return formatPlaylistMutationWithFallback(data, "Replaced playlist items");
}

/** Formats `spotify playlist remove` via `src/playlists/format.ts` (D1, D12, I1). */
export function formatPlaylistRemove(data: unknown): string {
  return formatPlaylistMutationWithFallback(data, "Removed from playlist");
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
