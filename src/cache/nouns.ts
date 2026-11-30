import type { EntityType, ItemSummary } from "../shared/entity.ts";

/** Current on-disk Metadata Cache schema version (D8, D48). */
export const CACHE_SCHEMA_VERSION = 2 as const;

/** Maximum number of entries retained in the Metadata Cache LRU store (D8, I4). */
export const CACHE_MAX_ENTRIES = 500;

/** Fixed time-to-live for cached metadata entries in whole days (D8, D48, I4). */
export const CACHE_TTL_DAYS = 30;

/** Fixed time-to-live for cached metadata entries in milliseconds (D8, D48, I4). */
export const CACHE_TTL_MS = CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;

/** Namespaced Metadata Cache key (`<type>:<id>`) isolating entity types (D8, I4). */
export type CacheKey = `${EntityType}:${string}`;

/** Single stored record inside Metadata Cache pairing an Item Summary with timestamps (D8, D48, D49). */
export type CacheEntry = {
  /** Normalized metadata summary cached for enrichment. */
  readonly summary: ItemSummary;
  /** Unix ms timestamp when the summary was fetched from Spotify (fixed for 30-day TTL). */
  readonly cachedAt: number;
  /** Unix ms timestamp of most recent read or write (updated for sliding LRU). */
  readonly accessedAt: number;
};

/** Serialized version 2 Metadata Cache structure persisted to `~/.spotify-cli/cache.json` (D8, D48). */
export type MetadataCacheData = {
  /** Schema version (`2`). */
  readonly version: typeof CACHE_SCHEMA_VERSION;
  /** Stored Cache Entries keyed by `<type>:<id>`. */
  readonly entries: Readonly<Record<string, CacheEntry>>;
};

/** Empty initialized version 2 {@link MetadataCacheData} constant. */
export const EMPTY_METADATA_CACHE: MetadataCacheData = {
  version: CACHE_SCHEMA_VERSION,
  entries: {},
};

/** Result of reading and validating `~/.spotify-cli/cache.json` from storage (D5, D48). */
export type StoredCacheRead =
  | { readonly kind: "missing" }
  | { readonly kind: "corrupted"; readonly reason: string }
  | { readonly kind: "present"; readonly data: MetadataCacheData };

/** Derived Cache Status computed from stored cache file state and Clock (D8, D47, D48, D49). */
export type CacheStatus = {
  /** Overall cache file state (`ready`, `empty`, or `corrupted`). */
  readonly status: "ready" | "empty" | "corrupted";
  /** Total stored entries currently in the cache (`0` when `empty` or `corrupted`). */
  readonly entries: number;
  /** Count of stored entries whose fixed 30-day TTL has elapsed. */
  readonly expired_entries: number;
  /** Maximum entries retained by LRU eviction (`500`). */
  readonly max_entries: number;
  /** Fixed TTL window in days (`30`). */
  readonly ttl_days: number;
  /** Display path of the Metadata Cache file. */
  readonly path: string;
};

/** Result emitted by `spotify cache clear` (D1, D8, D12, D48). */
export type CacheClearResult = {
  /** Constant action status (`"cleared"`). */
  readonly status: "cleared";
  /** Number of entries cleared (`0` when cache was already missing or corrupted). */
  readonly cleared_entries: number;
};

/** Error codes returned by Metadata Cache operations (D9, D13, D48). */
export type CacheErrorCode = "INVALID_ARGUMENT" | "API_ERROR";

/** Structured error returned by Metadata Cache ports or validation (D9, D13, D48). */
export type CacheError = {
  /** CLI exit code (`1` args, `3` API/storage failure). */
  readonly exitCode: 1 | 3;
  /** Stable machine-readable error code. */
  readonly code: CacheErrorCode;
  /** Human-readable error message. */
  readonly message: string;
};

/** Outcome of looking up a single `<type>:<id>` entry in {@link MetadataCacheData} (D8, D48, I4). */
export type CacheLookupResult =
  | {
      /** Cache hit with a fresh (non-expired) summary and updated LRU `accessedAt`. */
      readonly hit: true;
      /** Cached Item Summary. */
      readonly summary: ItemSummary;
      /** Updated cache snapshot with refreshed `accessedAt` timestamp. */
      readonly nextData: MetadataCacheData;
    }
  | {
      /** Cache miss (absent or expired beyond fixed 30-day TTL). */
      readonly hit: false;
      /** Unmodified cache snapshot. */
      readonly data: MetadataCacheData;
    };
