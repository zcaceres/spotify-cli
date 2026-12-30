/**
 * Shared internal helpers and normalized Zod sub-schemas for `--text` CLI formatters.
 *
 * @module
 */

import { z } from "zod";

/** Shorthand for a loosely-typed JSON record in raw-payload fallbacks. */
export type Rec = Record<string, unknown>;

/**
 * Coerces a value to a display string, treating `null`/`undefined` as `""`.
 *
 * @param v - Any value.
 * @returns String representation or empty string for nullish inputs.
 */
export function str(v: unknown): string {
  return v == null ? "" : String(v);
}

/**
 * Formats an array of Spotify artist objects (or a scalar) as comma-separated names.
 *
 * @param artists - The `artists` field from a Spotify API response.
 * @returns Comma-separated artist names.
 */
export function artistNames(artists: unknown): string {
  if (!Array.isArray(artists)) return str(artists);
  return artists.map((a) => (typeof a === "object" && a !== null ? str((a as Rec).name) : str(a))).join(", ");
}

/**
 * Formats a track-like object as `"Name - Artist1, Artist2"`.
 *
 * @param item - A Spotify track (or similar) object.
 * @returns Formatted single-line track label.
 */
export function trackLine(item: unknown): string {
  if (typeof item !== "object" || item === null) return str(item);
  const t = item as Rec;
  const name = str(t.name);
  const artists = t.artists ? artistNames(t.artists) : "";
  return artists ? `${name} - ${artists}` : name;
}

/**
 * Formats a raw Spotify track or episode payload safely without `[object Object]` (I2).
 *
 * @param item - Untrusted raw track or episode object.
 * @returns Formatted single-line label.
 */
export function rawQueueItemLine(item: unknown): string {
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

/**
 * Renders an array as a 1-indexed numbered list.
 *
 * @param items - Items to list.
 * @param formatter - Converts each item to a display string.
 * @returns Newline-joined numbered lines.
 */
export function numberedList(items: unknown[], formatter: (item: unknown) => string): string {
  return items.map((item, i) => `${i + 1}. ${formatter(item)}`).join("\n");
}

/**
 * Filters a raw array down to non-null object records for raw Spotify payload fallbacks (I2).
 *
 * @param items - Potentially sparse raw array.
 * @returns Non-null object records in order.
 */
export function nonNullRecords(items: unknown[] | undefined): Rec[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item): item is Rec => typeof item === "object" && item !== null);
}

/**
 * Produces a legacy fallback summary line for save/remove/follow/playlist mutations.
 * Prefers resolved item names; falls back to raw IDs.
 *
 * @param data - The output data object.
 * @param verb - Action label (e.g. `"Saved"`, `"Removed"`).
 * @returns Summary line.
 */
export function itemsSummary(data: Rec, verb: string): string {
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

/** Zod schema for normalized shared-kernel `ItemSummary` objects in CLI outputs. */
export const NormalizedItemSummarySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("track"), id: z.string(), name: z.string(), artist: z.string(), album: z.string() }),
  z.object({ type: z.literal("episode"), id: z.string(), name: z.string(), show: z.string() }),
  z.object({ type: z.literal("album"), id: z.string(), name: z.string(), artist: z.string() }),
  z.object({ type: z.literal("artist"), id: z.string(), name: z.string() }),
  z.object({ type: z.literal("playlist"), id: z.string(), name: z.string(), owner: z.string() }),
  z.object({ type: z.literal("show"), id: z.string(), name: z.string(), publisher: z.string() }),
  z.object({ type: z.literal("audiobook"), id: z.string(), name: z.string(), authors: z.string() }),
]);

/** Zod schema for normalized `ResolvedMatch` entries emitted when search-then-act resolves a query. */
export const NormalizedResolvedMatchSchema = z.object({
  query: z.string(),
  match: NormalizedItemSummarySchema,
});
