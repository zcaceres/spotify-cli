import type { OutputMode } from "../shared/types.ts";
import type { CacheClearResult, CacheStatus } from "./nouns.ts";

/**
 * Format {@link CacheStatus} in JSON or `--text` mode with full field parity (CA-3, D1, D47, D49, I1).
 *
 * @param status - Derived Cache Status snapshot.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatCacheStatusLines(status: CacheStatus, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(status)];
  }
  return [
    `Cache status: ${status.status}`,
    `Entries: ${status.entries} / ${status.max_entries} (expired: ${status.expired_entries})`,
    `TTL: ${status.ttl_days} days`,
    `Path: ${status.path}`,
  ];
}

/**
 * Format {@link CacheClearResult} in JSON or `--text` mode with full field parity (CA-4, D1, D8, D12, D48, I1).
 *
 * @param result - Cache clear outcome.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatCacheClearLines(result: CacheClearResult, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(result)];
  }
  const noun = result.cleared_entries === 1 ? "entry" : "entries";
  return [`Cleared metadata cache (${result.cleared_entries} ${noun})`];
}
