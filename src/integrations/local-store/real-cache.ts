import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { EMPTY_METADATA_CACHE, type MetadataCache, type StoredCacheRead } from "../../cache/nouns.ts";
import type { DeleteMetadataCache, Now, ReadMetadataCache, WriteMetadataCache } from "../../cache/ports.ts";
import { getCacheEntry, parseStoredCache, putCacheEntries, putCacheEntry } from "../../cache/verbs.ts";
import type { EntityType, ItemSummary } from "../../shared/entity.ts";
import { err, ok, type Result } from "../../shared/types.ts";
import { atomicWriteJson, defaultConfigDir, isEnoent } from "./fs.ts";

/** Options for constructing the real filesystem-backed Metadata Cache store adapter. */
export type RealCacheStoreOptions = {
  /** Override config directory (defaults to `~/.spotify-cli`; inject temp dir in tests per I10). */
  readonly configDir?: string;
  /** Override display path reported by `cache status` (defaults to `~/.spotify-cli/cache.json`). */
  readonly displayPath?: string;
};

/** Real filesystem-backed Metadata Cache store implementing cache persistence ports (CA-1..CA-4, D8, I4). */
export type RealCacheStore = {
  /** Display path reported by `cache status`. */
  readonly displayPath: string;
  /** Read and validate `cache.json` via Zod v2 schema. */
  readonly readCache: ReadMetadataCache;
  /** Atomically write `cache.json` with `0o600` permissions inside a `0o700` directory. */
  readonly writeCache: WriteMetadataCache;
  /** Delete `cache.json` idempotently, surfacing non-`ENOENT` OS errors as `API_ERROR`. */
  readonly deleteCache: DeleteMetadataCache;
};

/**
 * Per-command Metadata Cache runtime session linking `src/cache/` pure verbs with storage and clock ports
 * (CA-1, CA-2, CA-5, CA-6, D8, I4, I8).
 */
export type CacheSession = {
  /** Look up a fresh `<type>:<id>` entry in cache, updating `accessedAt` on hit. */
  readonly get: (type: EntityType, id: string) => Promise<ItemSummary | undefined>;
  /** Stage a single {@link ItemSummary} to persist on `flush()`. */
  readonly put: (summary: ItemSummary) => Promise<void>;
  /** Stage a batch of {@link ItemSummary} values to persist on `flush()`. */
  readonly putMany: (summaries: readonly ItemSummary[]) => Promise<void>;
  /** Refresh a cached playlist's name in place when `playlist update --name` succeeds. */
  readonly updatePlaylistNameIfCached: (playlistId: string, name: string) => Promise<void>;
  /** Persist any staged changes atomically at most once per command, swallowing disk write failures. */
  readonly flush: () => Promise<void>;
};

/** Factory creating a per-command {@link CacheSession} honoring `--no-cache` bypass. */
export type CreateCacheSession = (bypass: boolean) => CacheSession;

/**
 * Create a real filesystem-backed {@link RealCacheStore} with atomic `0o600` writes (CA-1..CA-4, D8, I4).
 *
 * @param options - Optional directory and display path overrides.
 * @returns Configured {@link RealCacheStore}.
 */
export function createRealCacheStore(options: RealCacheStoreOptions = {}): RealCacheStore {
  const configDir = options.configDir ?? defaultConfigDir();
  const cachePath = join(configDir, "cache.json");
  const displayPath = options.displayPath ?? "~/.spotify-cli/cache.json";

  const readCache: ReadMetadataCache = async (): Promise<StoredCacheRead> => {
    let raw: string;
    try {
      raw = await readFile(cachePath, "utf8");
    } catch (error) {
      if (isEnoent(error)) return { kind: "missing" };
      return { kind: "corrupted", reason: error instanceof Error ? error.message : String(error) };
    }
    return parseStoredCache(raw);
  };

  const writeCache: WriteMetadataCache = async (data) => {
    try {
      await atomicWriteJson(configDir, cachePath, data, ".cache.tmp");
      return ok(undefined);
    } catch (error) {
      return err({
        exitCode: 3,
        code: "API_ERROR",
        message: `Failed to write metadata cache: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  };

  const deleteCache: DeleteMetadataCache = async () => {
    try {
      await unlink(cachePath);
      return ok(undefined);
    } catch (error) {
      if (isEnoent(error)) return ok(undefined);
      return err({
        exitCode: 3,
        code: "API_ERROR",
        message: `Failed to delete metadata cache: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  };

  return {
    displayPath,
    readCache,
    writeCache,
    deleteCache,
  };
}

/**
 * Create a scoped {@link CacheSession} backed by the given storage and clock ports.
 *
 * When `bypass` is `true` (`--no-cache`), performs zero reads and zero writes (CA-6, D8, I4).
 *
 * @param ports - Cache storage and clock ports.
 * @param bypass - Whether global `--no-cache` bypass is active.
 * @returns Scoped {@link CacheSession}.
 */
export function createCacheSession(
  ports: {
    readonly readCache: ReadMetadataCache;
    readonly writeCache: WriteMetadataCache;
    readonly now: Now;
  },
  bypass: boolean,
): CacheSession {
  let loaded: MetadataCache | undefined;
  let dirty = false;

  const ensureLoaded = async (): Promise<MetadataCache> => {
    if (loaded !== undefined) return loaded;
    const stored = await ports.readCache();
    loaded = stored.kind === "present" ? stored.data : EMPTY_METADATA_CACHE;
    return loaded;
  };

  return {
    get: async (type, id) => {
      if (bypass) return undefined;
      const data = await ensureLoaded();
      const lookup = getCacheEntry(data, type, id, ports.now());
      if (!lookup.hit) return undefined;
      loaded = lookup.nextData;
      dirty = true;
      return lookup.summary;
    },
    put: async (summary) => {
      if (bypass) return;
      const data = await ensureLoaded();
      loaded = putCacheEntry(data, summary, ports.now());
      dirty = true;
    },
    putMany: async (summaries) => {
      if (bypass || summaries.length === 0) return;
      const data = await ensureLoaded();
      loaded = putCacheEntries(data, summaries, ports.now());
      dirty = true;
    },
    updatePlaylistNameIfCached: async (playlistId, name) => {
      if (bypass) return;
      const data = await ensureLoaded();
      const nowMs = ports.now();
      const lookup = getCacheEntry(data, "playlist", playlistId, nowMs);
      if (!lookup.hit || lookup.summary.type !== "playlist") return;
      loaded = putCacheEntry(lookup.nextData, { ...lookup.summary, name }, nowMs);
      dirty = true;
    },
    flush: async () => {
      if (bypass || !dirty || loaded === undefined) return;
      dirty = false;
      // Best-effort flush: swallow write errors so commands never fail due to cache disk issues (D8, I8).
      await ports.writeCache(loaded);
    },
  };
}

/**
 * Build a default {@link CreateCacheSession} backed by `~/.spotify-cli/cache.json` and `Date.now`.
 *
 * @param store - Optional {@link RealCacheStore} override.
 * @param now - Optional Clock port override.
 * @returns {@link CreateCacheSession} factory.
 */
export function createRealCacheSessionFactory(
  store: RealCacheStore = createRealCacheStore(),
  now: Now = () => Date.now(),
): CreateCacheSession {
  return (bypass) =>
    createCacheSession(
      {
        readCache: store.readCache,
        writeCache: store.writeCache,
        now,
      },
      bypass,
    );
}

/**
 * Passively store one or more {@link ItemSummary} values from a live read in a single flush (CA-5, D8).
 *
 * @param makeSession - Per-command cache session factory.
 * @param bypass - Whether global `--no-cache` bypass is active.
 * @param summaries - Item Summaries observed from Spotify.
 */
export async function rememberCacheSummaries(
  makeSession: CreateCacheSession,
  bypass: boolean,
  summaries: readonly ItemSummary[],
): Promise<void> {
  if (bypass || summaries.length === 0) return;
  const cache = makeSession(false);
  await cache.putMany(summaries);
  await cache.flush();
}

/** An item eligible for best-effort Metadata Cache enrichment. */
export type EnrichableItem<T extends EntityType> = {
  /** Spotify entity type. */
  readonly type: T;
  /** Spotify entity ID. */
  readonly id: string;
  /** Optional already-resolved {@link ItemSummary} (e.g., from search-then-act). */
  readonly summary?: ItemSummary;
};

/**
 * Resolve {@link ItemSummary} records for a list of items using the given {@link CacheSession} and fallback lookup
 * port on a best-effort basis, flushing staged cache updates at most once (CA-2, D8, D12, I8).
 *
 * @param cache - Scoped per-command {@link CacheSession}.
 * @param items - Items to enrich in order.
 * @param lookup - Spotify Web API lookup port invoked only on cache misses.
 * @returns Complete ordered summaries, or `undefined` if `items` is empty or any lookup fails.
 */
export async function enrichItemsWithCache<T extends EntityType>(
  cache: CacheSession,
  items: readonly EnrichableItem<T>[],
  lookup: (type: T, id: string) => Promise<Result<ItemSummary | undefined, unknown>>,
): Promise<readonly ItemSummary[] | undefined> {
  if (items.length === 0) return undefined;
  const summaries: ItemSummary[] = [];
  for (const item of items) {
    if (item.summary !== undefined) {
      await cache.put(item.summary);
      summaries.push(item.summary);
      continue;
    }
    const cached = await cache.get(item.type, item.id);
    if (cached !== undefined) {
      summaries.push(cached);
      continue;
    }
    try {
      const looked = await lookup(item.type, item.id);
      if (!looked.ok || looked.value === undefined) {
        await cache.flush();
        return undefined;
      }
      await cache.put(looked.value);
      summaries.push(looked.value);
    } catch {
      await cache.flush();
      return undefined;
    }
  }
  await cache.flush();
  return summaries;
}
