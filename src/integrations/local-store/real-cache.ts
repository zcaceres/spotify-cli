import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { EMPTY_METADATA_CACHE, type MetadataCache, type StoredCacheRead } from "../../cache/nouns.ts";
import type { DeleteMetadataCache, Now, ReadMetadataCache, WriteMetadataCache } from "../../cache/ports.ts";
import { getCacheEntry, parseStoredCache, putCacheEntries, putCacheEntry } from "../../cache/verbs.ts";
import type { EntityType, ItemSummary } from "../../shared/entity.ts";
import { err, ok } from "../../shared/types.ts";

/** Options for constructing the real filesystem-backed Metadata Cache store adapter. */
export type RealCacheStoreOptions = {
  /** Override config directory (defaults to `~/.spotify-cli`; inject temp dir in tests per I10). */
  readonly configDir?: string;
  /** Override display path reported by `cache status` (defaults to `~/.spotify-cli/cache.json`). */
  readonly displayPath?: string;
};

/** Real filesystem-backed Metadata Cache store implementing cache persistence ports (CA-1..CA-4, D8, D48, I4). */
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
 * (CA-1, CA-2, CA-5, CA-6, D8, D47, D48, I4, I8).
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

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function atomicWriteCacheJson(dir: string, filePath: string, data: MetadataCache): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const tmpPath = join(dir, `.cache.tmp.${process.pid}.${crypto.randomUUID()}`);
  const serialized = JSON.stringify(data, null, 2);
  try {
    await writeFile(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    await chmod(tmpPath, 0o600);
    await rename(tmpPath, filePath);
  } catch (error) {
    await unlink(tmpPath).catch(() => {});
    throw error;
  }
}

/**
 * Create a real filesystem-backed {@link RealCacheStore} with atomic `0o600` writes (CA-1..CA-4, D8, D48, I4).
 *
 * @param options - Optional directory and display path overrides.
 * @returns Configured {@link RealCacheStore}.
 */
export function createRealCacheStore(options: RealCacheStoreOptions = {}): RealCacheStore {
  const configDir = options.configDir ?? join(homedir(), ".spotify-cli");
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
      await atomicWriteCacheJson(configDir, cachePath, data);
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
 * When `bypass` is `true` (`--no-cache`), performs zero reads and zero writes (CA-6, D47, I4).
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
      // Best-effort flush: swallow write errors so commands never fail due to cache disk issues (D48, I8).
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
 * Passively store one or more {@link ItemSummary} values from a live read in a single flush (CA-5, D47).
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
