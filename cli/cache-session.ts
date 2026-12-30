import {
  type CacheSession,
  createCacheSession,
  enrichItemsWithCache,
  rememberCacheSummaries,
} from "../src/integrations/local-store/real-cache.ts";
import type { ItemSummary } from "../src/shared/entity.ts";
import type { World } from "./world.ts";

/**
 * Per-command Metadata Cache helper for the harness linking `src/cache/` with `world.store` and `world.clock`
 * (CA-1, CA-2, CA-5, CA-6, D8, I4, I8).
 */
export type HarnessCacheSession = CacheSession;

export { enrichItemsWithCache };

/**
 * Create a {@link HarnessCacheSession} scoped to one harness command invocation.
 *
 * @param world - Current harness {@link World}.
 * @returns Scoped {@link HarnessCacheSession}.
 */
export function createHarnessCacheSession(world: World): HarnessCacheSession {
  return createCacheSession(
    {
      readCache: world.store.readCache,
      writeCache: world.store.writeCache,
      now: () => world.clock.now().getTime(),
    },
    world.noCache === true,
  );
}

/**
 * Passively cache one or more {@link ItemSummary} values from a live read in a single flush (CA-5, D8).
 *
 * @param world - Current harness {@link World}.
 * @param summaries - Item Summaries observed from Spotify.
 */
export async function rememberSummaries(world: World, summaries: readonly ItemSummary[]): Promise<void> {
  await rememberCacheSummaries(() => createHarnessCacheSession(world), world.noCache === true, summaries);
}
