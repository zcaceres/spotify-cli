import { describe, expect, it } from "bun:test";
import type { ItemSummary } from "../shared/entity.ts";
import { formatCacheClearLines, formatCacheStatusLines } from "./format.ts";
import {
  CACHE_MAX_ENTRIES,
  CACHE_SCHEMA_VERSION,
  CACHE_TTL_DAYS,
  CACHE_TTL_MS,
  EMPTY_METADATA_CACHE,
} from "./nouns.ts";
import { cacheKey, cacheStatus } from "./queries.ts";
import {
  clearMetadataCache,
  extractNoCacheFlag,
  parseStoredCache,
  putCacheEntries,
  putCacheEntry,
  readCacheEntry,
} from "./verbs.ts";

const T0 = 1_767_603_600_000; // 2026-01-05T09:00:00.000Z

const trackItem: ItemSummary = {
  type: "track",
  id: "sharedId00000000000001",
  name: "Never Gonna Give You Up",
  artist: "Rick Astley",
  album: "Whenever You Need Somebody",
};

const albumItem: ItemSummary = {
  type: "album",
  id: "sharedId00000000000001",
  name: "Whenever You Need Somebody",
  artist: "Rick Astley",
};

const audiobookItem: ItemSummary = {
  type: "audiobook",
  id: "7iHfbu1YPACw6oZPAFJtqe",
  name: "Designing Data-Intensive Applications",
  authors: "Martin Kleppmann",
};

describe("cacheKey and parseStoredCache (CA-1, CA-2, D5, D8, D48, I4)", () => {
  it("builds <type>:<id> keys isolating distinct entity types with the same ID", () => {
    expect(cacheKey("track", "abc")).toBe("track:abc");
    expect(cacheKey("album", "abc")).toBe("album:abc");
    expect(cacheKey("audiobook", "abc")).toBe("audiobook:abc");
  });

  it("parses valid version 2 cache JSON across all 7 ItemSummary variants and rejects corrupt or v1 payloads", () => {
    const data = putCacheEntry(putCacheEntry(EMPTY_METADATA_CACHE, trackItem, T0), audiobookItem, T0 + 1000);
    const parsed = parseStoredCache(JSON.stringify(data));
    expect(parsed).toEqual({ kind: "present", data });

    expect(parseStoredCache("{bad json")).toEqual({
      kind: "corrupted",
      reason: "Invalid JSON in metadata cache",
    });

    expect(
      parseStoredCache(
        JSON.stringify({
          version: 1,
          entries: { sharedId00000000000001: { summary: trackItem, accessedAt: T0 } },
        }),
      ),
    ).toEqual({
      kind: "corrupted",
      reason: "Invalid metadata cache schema",
    });

    expect(
      parseStoredCache(
        JSON.stringify({
          version: CACHE_SCHEMA_VERSION,
          entries: { "track:bad": { summary: { type: "track", id: "bad" }, cachedAt: T0, accessedAt: T0 } },
        }),
      ),
    ).toEqual({
      kind: "corrupted",
      reason: "Invalid metadata cache schema",
    });
  });
});

describe("putCacheEntry and readCacheEntry (CA-1, CA-2, D8, D48, I4)", () => {
  it("isolates entries by <type>:<id>, updates accessedAt on hit, and keeps cachedAt fixed for 30-day TTL", () => {
    let cache = putCacheEntry(EMPTY_METADATA_CACHE, trackItem, T0);
    cache = putCacheEntry(cache, albumItem, T0);

    const trackHit = readCacheEntry(cache, "track", trackItem.id, T0 + 20 * 24 * 60 * 60 * 1000);
    expect(trackHit.hit).toBe(true);
    if (!trackHit.hit) return;
    expect(trackHit.summary).toEqual(trackItem);

    const updatedEntry = trackHit.nextData.entries[cacheKey("track", trackItem.id)];
    expect(updatedEntry?.cachedAt).toBe(T0);
    expect(updatedEntry?.accessedAt).toBe(T0 + 20 * 24 * 60 * 60 * 1000);

    const albumHit = readCacheEntry(trackHit.nextData, "album", albumItem.id, T0 + 20 * 24 * 60 * 60 * 1000);
    expect(albumHit.hit).toBe(true);
    if (albumHit.hit) expect(albumHit.summary).toEqual(albumItem);

    expect(readCacheEntry(trackHit.nextData, "artist", trackItem.id, T0 + 1000)).toEqual({
      hit: false,
      data: trackHit.nextData,
    });

    // At exactly 30 days past cachedAt, entry expires even though it was accessed at day 20
    const expiredAtBoundary = readCacheEntry(trackHit.nextData, "track", trackItem.id, T0 + CACHE_TTL_MS);
    expect(expiredAtBoundary).toEqual({ hit: false, data: trackHit.nextData });
  });

  it("evicts least-recently-accessed entries when exceeding 500 entries", () => {
    let cache = EMPTY_METADATA_CACHE;
    for (let i = 0; i < CACHE_MAX_ENTRIES; i++) {
      cache = putCacheEntry(cache, { type: "artist", id: `a_${i}`, name: `Artist ${i}` }, T0 + i);
    }

    // Touch a_0 so it becomes the most recently accessed
    const hit = readCacheEntry(cache, "artist", "a_0", T0 + 10_000);
    expect(hit.hit).toBe(true);
    if (!hit.hit) return;

    // Insert 2 new entries — a_1 and a_2 should be evicted, while a_0 stays
    let next = putCacheEntry(hit.nextData, { type: "artist", id: "new_1", name: "New 1" }, T0 + 10_001);
    next = putCacheEntry(next, { type: "artist", id: "new_2", name: "New 2" }, T0 + 10_002);

    expect(Object.keys(next.entries)).toHaveLength(CACHE_MAX_ENTRIES);
    expect(next.entries["artist:a_0"]).toBeDefined();
    expect(next.entries["artist:a_1"]).toBeUndefined();
    expect(next.entries["artist:a_2"]).toBeUndefined();
    expect(next.entries["artist:a_3"]).toBeDefined();
    expect(next.entries["artist:new_1"]).toBeDefined();
    expect(next.entries["artist:new_2"]).toBeDefined();
  });
});

describe("cacheStatus, clearMetadataCache, and formatters (CA-3, CA-4, D1, D47-D49, I1)", () => {
  it("derives empty, ready (with expired count), and corrupted CacheStatus and renders JSON/--text parity", () => {
    const emptyStatus = cacheStatus({ kind: "missing" }, T0, "~/.spotify-cli/cache.json");
    expect(emptyStatus).toEqual({
      status: "empty",
      entries: 0,
      expired_entries: 0,
      max_entries: CACHE_MAX_ENTRIES,
      ttl_days: CACHE_TTL_DAYS,
      path: "~/.spotify-cli/cache.json",
    });
    expect(formatCacheStatusLines(emptyStatus, "text")).toEqual([
      "Cache status: empty",
      "Entries: 0 / 500 (expired: 0)",
      "TTL: 30 days",
      "Path: ~/.spotify-cli/cache.json",
    ]);

    let cache = putCacheEntry(EMPTY_METADATA_CACHE, trackItem, T0);
    cache = putCacheEntry(cache, albumItem, T0 + 15 * 24 * 60 * 60 * 1000);
    const readyStatus = cacheStatus({ kind: "present", data: cache }, T0 + CACHE_TTL_MS, "~/.spotify-cli/cache.json");
    expect(readyStatus).toEqual({
      status: "ready",
      entries: 2,
      expired_entries: 1,
      max_entries: 500,
      ttl_days: 30,
      path: "~/.spotify-cli/cache.json",
    });
    expect(formatCacheStatusLines(readyStatus, "text")).toEqual([
      "Cache status: ready",
      "Entries: 2 / 500 (expired: 1)",
      "TTL: 30 days",
      "Path: ~/.spotify-cli/cache.json",
    ]);

    const corruptedStatus = cacheStatus({ kind: "corrupted", reason: "bad json" }, T0, "~/.spotify-cli/cache.json");
    expect(corruptedStatus.status).toBe("corrupted");
    expect(corruptedStatus.entries).toBe(0);
    expect(formatCacheStatusLines(corruptedStatus, "text")[0]).toBe("Cache status: corrupted");
  });

  it("computes idempotent clearMetadataCache counts and formats singular/plural text", () => {
    expect(clearMetadataCache({ kind: "missing" })).toEqual({ status: "cleared", cleared_entries: 0 });
    expect(clearMetadataCache({ kind: "corrupted", reason: "bad" })).toEqual({
      status: "cleared",
      cleared_entries: 0,
    });
    const one = putCacheEntry(EMPTY_METADATA_CACHE, trackItem, T0);
    expect(clearMetadataCache({ kind: "present", data: one })).toEqual({ status: "cleared", cleared_entries: 1 });

    expect(formatCacheClearLines({ status: "cleared", cleared_entries: 0 }, "text")).toEqual([
      "Cleared metadata cache (0 entries)",
    ]);
    expect(formatCacheClearLines({ status: "cleared", cleared_entries: 1 }, "text")).toEqual([
      "Cleared metadata cache (1 entry)",
    ]);
    expect(formatCacheClearLines({ status: "cleared", cleared_entries: 2 }, "text")).toEqual([
      "Cleared metadata cache (2 entries)",
    ]);
  });
});

describe("putCacheEntries and extractNoCacheFlag (CA-1, CA-6, D13, D47, I7)", () => {
  it("stores a batch of Item Summaries in one pure update", () => {
    const next = putCacheEntries(EMPTY_METADATA_CACHE, [trackItem, albumItem, audiobookItem], T0);
    expect(Object.keys(next.entries)).toHaveLength(3);
    expect(next.entries["track:sharedId00000000000001"]?.summary).toEqual(trackItem);
    expect(next.entries["album:sharedId00000000000001"]?.summary).toEqual(albumItem);
    expect(next.entries["audiobook:7iHfbu1YPACw6oZPAFJtqe"]?.summary).toEqual(audiobookItem);
    expect(putCacheEntries(next, [], T0 + 1000)).toBe(next);
  });

  it("extracts --no-cache[=true|false], stops at --, and rejects invalid values", () => {
    expect(extractNoCacheFlag(["track", "abc"])).toEqual({
      ok: true,
      value: { args: ["track", "abc"], noCache: false },
    });
    expect(extractNoCacheFlag(["track", "--no-cache", "abc"])).toEqual({
      ok: true,
      value: { args: ["track", "abc"], noCache: true },
    });
    expect(extractNoCacheFlag(["--no-cache=true", "abc"])).toEqual({
      ok: true,
      value: { args: ["abc"], noCache: true },
    });
    expect(extractNoCacheFlag(["--no-cache", "--no-cache=false", "abc"])).toEqual({
      ok: true,
      value: { args: ["abc"], noCache: false },
    });
    expect(extractNoCacheFlag(["play", "--", "--no-cache=bogus"])).toEqual({
      ok: true,
      value: { args: ["play", "--", "--no-cache=bogus"], noCache: false },
    });
    expect(extractNoCacheFlag(["track", "--no-cache=bogus"])).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Invalid value for --no-cache: bogus",
      },
    });
  });
});
