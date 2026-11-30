import { z } from "zod";
import type { EntityType, ItemSummary } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import {
  CACHE_MAX_ENTRIES,
  CACHE_SCHEMA_VERSION,
  CACHE_TTL_MS,
  type CacheClearResult,
  type CacheEntry,
  type CacheError,
  type CacheLookupResult,
  type MetadataCacheData,
  type StoredCacheRead,
} from "./nouns.ts";
import { cacheKey } from "./queries.ts";

const ItemSummarySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("track"), id: z.string(), name: z.string(), artist: z.string(), album: z.string() }),
  z.object({ type: z.literal("episode"), id: z.string(), name: z.string(), show: z.string() }),
  z.object({ type: z.literal("album"), id: z.string(), name: z.string(), artist: z.string() }),
  z.object({ type: z.literal("artist"), id: z.string(), name: z.string() }),
  z.object({ type: z.literal("playlist"), id: z.string(), name: z.string(), owner: z.string() }),
  z.object({ type: z.literal("show"), id: z.string(), name: z.string(), publisher: z.string() }),
  z.object({ type: z.literal("audiobook"), id: z.string(), name: z.string(), authors: z.string() }),
]);

const CacheEntrySchema = z.object({
  summary: ItemSummarySchema,
  cachedAt: z.number().finite(),
  accessedAt: z.number().finite(),
});

const MetadataCacheDataSchema = z.object({
  version: z.literal(CACHE_SCHEMA_VERSION),
  entries: z.record(z.string(), CacheEntrySchema),
});

/**
 * Parse and validate raw `cache.json` text into a {@link StoredCacheRead} (CA-2, D5, D8, D48).
 *
 * Rejects invalid JSON, unsupported versions (including legacy v1), and malformed entries as `{ kind: "corrupted" }`.
 *
 * @param raw - Raw UTF-8 text read from `cache.json`.
 * @returns Validated {@link StoredCacheRead}.
 */
export function parseStoredCache(raw: string): StoredCacheRead {
  let jsonValue: unknown;
  try {
    jsonValue = JSON.parse(raw);
  } catch {
    return { kind: "corrupted", reason: "Invalid JSON in metadata cache" };
  }

  const parsed = MetadataCacheDataSchema.safeParse(jsonValue);
  if (!parsed.success) {
    return { kind: "corrupted", reason: "Invalid metadata cache schema" };
  }

  for (const [key, entry] of Object.entries(parsed.data.entries)) {
    if (key !== cacheKey(entry.summary.type, entry.summary.id)) {
      return { kind: "corrupted", reason: "Invalid metadata cache schema" };
    }
  }

  return { kind: "present", data: parsed.data };
}

/**
 * Look up a single `<type>:<id>` entry in {@link MetadataCacheData}, honoring the fixed 30-day TTL and
 * updating `accessedAt` on fresh hits for sliding LRU (CA-1, CA-2, D8, D48, I4).
 *
 * @param data - Current in-memory Metadata Cache snapshot.
 * @param type - Entity type to look up.
 * @param id - Entity ID to look up.
 * @param nowMs - Current Unix timestamp in milliseconds from the Clock port.
 * @returns Lookup outcome (`CacheLookupResult`) indicating hit (with updated snapshot) or miss.
 */
export function readCacheEntry(
  data: MetadataCacheData,
  type: EntityType,
  id: string,
  nowMs: number,
): CacheLookupResult {
  const key = cacheKey(type, id);
  const existing = data.entries[key];
  if (existing === undefined) {
    return { hit: false, data };
  }
  if (nowMs - existing.cachedAt >= CACHE_TTL_MS) {
    return { hit: false, data };
  }
  const updatedEntry: CacheEntry = {
    summary: existing.summary,
    cachedAt: existing.cachedAt,
    accessedAt: nowMs,
  };
  return {
    hit: true,
    summary: existing.summary,
    nextData: {
      version: CACHE_SCHEMA_VERSION,
      entries: {
        ...data.entries,
        [key]: updatedEntry,
      },
    },
  };
}

/**
 * Insert or overwrite an {@link ItemSummary} under `<type>:<id>` and evict least-recently-accessed entries
 * beyond `maxEntries` (default 500) (CA-1, D8, D48, I4).
 *
 * @param data - Current in-memory Metadata Cache snapshot.
 * @param summary - Normalized Item Summary to store.
 * @param nowMs - Current Unix timestamp in milliseconds from the Clock port.
 * @param maxEntries - Maximum entry cap (defaults to {@link CACHE_MAX_ENTRIES}).
 * @returns Updated {@link MetadataCacheData}.
 */
export function putCacheEntry(
  data: MetadataCacheData,
  summary: ItemSummary,
  nowMs: number,
  maxEntries: number = CACHE_MAX_ENTRIES,
): MetadataCacheData {
  const key = cacheKey(summary.type, summary.id);
  const nextEntries: Record<string, CacheEntry> = {
    ...data.entries,
    [key]: {
      summary,
      cachedAt: nowMs,
      accessedAt: nowMs,
    },
  };

  const keys = Object.keys(nextEntries);
  if (keys.length > maxEntries) {
    keys.sort((left, right) => {
      const leftAccess = nextEntries[left]?.accessedAt ?? 0;
      const rightAccess = nextEntries[right]?.accessedAt ?? 0;
      return leftAccess - rightAccess;
    });
    const evictCount = keys.length - maxEntries;
    for (let i = 0; i < evictCount; i += 1) {
      const evictKey = keys[i];
      if (evictKey !== undefined) {
        delete nextEntries[evictKey];
      }
    }
  }

  return {
    version: CACHE_SCHEMA_VERSION,
    entries: nextEntries,
  };
}

/**
 * Insert or overwrite a batch of {@link ItemSummary} values in one pure update, evicting least-recently-accessed
 * entries beyond `maxEntries` (default 500) (CA-1, CA-5, D8, D48, I4).
 *
 * @param data - Current in-memory Metadata Cache snapshot.
 * @param summaries - Normalized Item Summaries to store in order.
 * @param nowMs - Current Unix timestamp in milliseconds from the Clock port.
 * @param maxEntries - Maximum entry cap (defaults to {@link CACHE_MAX_ENTRIES}).
 * @returns Updated {@link MetadataCacheData} (or `data` unchanged when `summaries` is empty).
 */
export function putCacheEntries(
  data: MetadataCacheData,
  summaries: readonly ItemSummary[],
  nowMs: number,
  maxEntries: number = CACHE_MAX_ENTRIES,
): MetadataCacheData {
  if (summaries.length === 0) return data;
  let next = data;
  for (const summary of summaries) {
    next = putCacheEntry(next, summary, nowMs, maxEntries);
  }
  return next;
}

/**
 * Strip and validate the global `--no-cache[=true|false]` flag from CLI tokens before `--` (CA-6, D13, D47, I7).
 *
 * @param rawArgs - Raw command-line tokens.
 * @returns Cleaned tokens and resolved `noCache` boolean, or `INVALID_ARGUMENT` {@link CacheError}.
 */
export function extractNoCacheFlag(
  rawArgs: readonly string[],
): Result<{ readonly args: readonly string[]; readonly noCache: boolean }, CacheError> {
  const ddIdx = rawArgs.indexOf("--");
  const boundary = ddIdx === -1 ? rawArgs.length : ddIdx;
  const cleaned: string[] = [];
  let noCache = false;

  for (let i = 0; i < rawArgs.length; i += 1) {
    const token = rawArgs[i];
    if (token === undefined) continue;
    if (i < boundary && token === "--no-cache") {
      noCache = true;
      continue;
    }
    if (i < boundary && token.startsWith("--no-cache=")) {
      const value = token.slice("--no-cache=".length);
      if (value === "true") {
        noCache = true;
        continue;
      }
      if (value === "false") {
        noCache = false;
        continue;
      }
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: `Invalid value for --no-cache: ${value}`,
      });
    }
    cleaned.push(token);
  }

  return ok({ args: cleaned, noCache });
}

/**
 * Compute the idempotent `CacheClearResult` for clearing Metadata Cache (CA-4, D8, D12, D48).
 *
 * @param stored - Cache file state observed prior to deletion.
 * @returns Clear outcome (`CacheClearResult`) reporting cleared entry count (`0` when missing or corrupted).
 */
export function clearMetadataCache(stored: StoredCacheRead): CacheClearResult {
  switch (stored.kind) {
    case "missing":
    case "corrupted":
      return { status: "cleared", cleared_entries: 0 };
    case "present":
      return { status: "cleared", cleared_entries: Object.keys(stored.data.entries).length };
    default:
      return stored satisfies never;
  }
}
