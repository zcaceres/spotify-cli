import type { EntityType } from "../shared/entity.ts";
import {
  CACHE_MAX_ENTRIES,
  CACHE_TTL_DAYS,
  CACHE_TTL_MS,
  type CacheKey,
  type CacheStatus,
  type StoredCacheRead,
} from "./nouns.ts";

/**
 * Build the namespaced `<type>:<id>` Metadata Cache key for an entity (D8, I4).
 *
 * @param type - Spotify entity type.
 * @param id - Spotify entity ID.
 * @returns Namespaced {@link CacheKey}.
 */
export function cacheKey(type: EntityType, id: string): CacheKey {
  return `${type}:${id}`;
}

/**
 * Derive {@link CacheStatus} from the stored cache read and current Clock time (CA-3, D8, D47, D48, D49).
 *
 * @param stored - Current stored cache state (`missing`, `corrupted`, or `present`).
 * @param nowMs - Current Unix timestamp in milliseconds.
 * @param path - Display path of the Metadata Cache file.
 * @returns Derived {@link CacheStatus}.
 */
export function cacheStatus(stored: StoredCacheRead, nowMs: number, path: string): CacheStatus {
  switch (stored.kind) {
    case "missing":
      return {
        status: "empty",
        entries: 0,
        expired_entries: 0,
        max_entries: CACHE_MAX_ENTRIES,
        ttl_days: CACHE_TTL_DAYS,
        path,
      };
    case "corrupted":
      return {
        status: "corrupted",
        entries: 0,
        expired_entries: 0,
        max_entries: CACHE_MAX_ENTRIES,
        ttl_days: CACHE_TTL_DAYS,
        path,
      };
    case "present": {
      const entryList = Object.values(stored.data.entries);
      const totalEntries = entryList.length;
      let expiredEntries = 0;
      for (const entry of entryList) {
        if (nowMs - entry.cachedAt >= CACHE_TTL_MS) {
          expiredEntries += 1;
        }
      }
      return {
        status: totalEntries === 0 ? "empty" : "ready",
        entries: totalEntries,
        expired_entries: expiredEntries,
        max_entries: CACHE_MAX_ENTRIES,
        ttl_days: CACHE_TTL_DAYS,
        path,
      };
    }
    default:
      return stored satisfies never;
  }
}
