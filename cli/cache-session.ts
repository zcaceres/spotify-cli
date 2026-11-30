import { EMPTY_METADATA_CACHE, type MetadataCacheData } from "../src/cache/nouns.ts";
import { putCacheEntries, putCacheEntry, readCacheEntry } from "../src/cache/verbs.ts";
import type { EntityType, ItemSummary } from "../src/shared/entity.ts";
import type { World } from "./world.ts";

/**
 * Per-command Metadata Cache helper for the harness linking `src/cache/` with `world.store` and `world.clock`
 * (CA-1, CA-2, CA-5, CA-6, D8, D47, D48, I4, I8).
 *
 * - When `world.noCache` is `true`, skips all cache reads and writes (pure zero-I/O bypass).
 * - Otherwise loads `cache.json` lazily at most once, degrades `missing`/`corrupted` to empty, and flushes
 *   at most once per command swallowing disk write errors best-effort.
 */
export type HarnessCacheSession = {
  /** Look up a fresh `<type>:<id>` entry in cache, updating `accessedAt` on hit. */
  readonly get: (type: EntityType, id: string) => Promise<ItemSummary | undefined>;
  /** Stage a single {@link ItemSummary} to persist on `flush()`. */
  readonly put: (summary: ItemSummary) => Promise<void>;
  /** Stage a batch of {@link ItemSummary} values to persist on `flush()`. */
  readonly putMany: (summaries: readonly ItemSummary[]) => Promise<void>;
  /** Refresh a cached playlist's name in place when `playlist-update --name` succeeds. */
  readonly updatePlaylistNameIfCached: (playlistId: string, name: string) => Promise<void>;
  /** Persist any staged changes atomically at most once per command, swallowing disk write failures. */
  readonly flush: () => Promise<void>;
};

/**
 * Create a {@link HarnessCacheSession} scoped to one harness command invocation.
 *
 * @param world - Current harness {@link World}.
 * @returns Scoped {@link HarnessCacheSession}.
 */
export function createHarnessCacheSession(world: World): HarnessCacheSession {
  const bypass = world.noCache === true;
  let loaded: MetadataCacheData | undefined;
  let dirty = false;

  const ensureLoaded = async (): Promise<MetadataCacheData> => {
    if (loaded !== undefined) return loaded;
    const stored = await world.store.readCache();
    loaded = stored.kind === "present" ? stored.data : EMPTY_METADATA_CACHE;
    return loaded;
  };

  return {
    get: async (type, id) => {
      if (bypass) return undefined;
      const data = await ensureLoaded();
      const lookup = readCacheEntry(data, type, id, world.clock.now().getTime());
      if (!lookup.hit) return undefined;
      loaded = lookup.nextData;
      dirty = true;
      return lookup.summary;
    },
    put: async (summary) => {
      if (bypass) return;
      const data = await ensureLoaded();
      loaded = putCacheEntry(data, summary, world.clock.now().getTime());
      dirty = true;
    },
    putMany: async (summaries) => {
      if (bypass || summaries.length === 0) return;
      const data = await ensureLoaded();
      loaded = putCacheEntries(data, summaries, world.clock.now().getTime());
      dirty = true;
    },
    updatePlaylistNameIfCached: async (playlistId, name) => {
      if (bypass) return;
      const data = await ensureLoaded();
      const nowMs = world.clock.now().getTime();
      const lookup = readCacheEntry(data, "playlist", playlistId, nowMs);
      if (!lookup.hit || lookup.summary.type !== "playlist") return;
      loaded = putCacheEntry(lookup.nextData, { ...lookup.summary, name }, nowMs);
      dirty = true;
    },
    flush: async () => {
      if (bypass || !dirty || loaded === undefined) return;
      dirty = false;
      // Best-effort flush: swallow write errors so commands never fail due to cache disk issues (D48, I8).
      await world.store.writeCache(loaded);
    },
  };
}

/**
 * Passively cache one or more {@link ItemSummary} values from a live read in a single flush (CA-5, D47).
 *
 * @param world - Current harness {@link World}.
 * @param summaries - Item Summaries observed from Spotify.
 */
export async function rememberSummaries(world: World, summaries: readonly ItemSummary[]): Promise<void> {
  if (world.noCache === true || summaries.length === 0) return;
  const cache = createHarnessCacheSession(world);
  await cache.putMany(summaries);
  await cache.flush();
}
