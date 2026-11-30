import { formatCacheClearLines, formatCacheStatusLines } from "../../src/cache/format.ts";
import { EMPTY_METADATA_CACHE } from "../../src/cache/nouns.ts";
import { cacheKey, cacheStatus } from "../../src/cache/queries.ts";
import { clearMetadataCache, putCacheEntry, readCacheEntry } from "../../src/cache/verbs.ts";
import type { EntityType, ItemSummary } from "../../src/shared/entity.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

const CACHE_DISPLAY_PATH = "~/.spotify-cli/cache.json";

const VALID_ENTITY_TYPES: ReadonlySet<string> = new Set<EntityType>([
  "track",
  "album",
  "artist",
  "playlist",
  "show",
  "episode",
  "audiobook",
]);

function isEntityType(value: string): value is EntityType {
  return VALID_ENTITY_TYPES.has(value);
}

function parseModeAndRejectExtra(rawArgs: readonly string[]): Result<OutputMode, string> {
  let mode: OutputMode = "json";
  for (const token of rawArgs) {
    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    if (token.startsWith("--")) {
      return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
    }
    return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${token}`);
  }
  return ok(mode);
}

function formatSummaryText(summary: ItemSummary): string {
  switch (summary.type) {
    case "track":
      return `${summary.name} - ${summary.artist} (${summary.album})`;
    case "episode":
      return `${summary.name} - ${summary.show}`;
    case "album":
      return `${summary.name} - ${summary.artist}`;
    case "artist":
      return summary.name;
    case "playlist":
      return `${summary.name} - ${summary.owner}`;
    case "show":
      return `${summary.name} - ${summary.publisher}`;
    case "audiobook":
      return `${summary.name} - ${summary.authors}`;
    default:
      return summary satisfies never;
  }
}

/** Domain command: `cache-status [--text[=true|false]]`. */
export const cacheStatusCmd: Command = {
  kind: "domain",
  usage: "cache-status [--text[=true|false]]",
  summary: "check Metadata Cache status, entry counts, TTL, and path (CA-3)",
  run: async (args, world) => {
    const modeResult = parseModeAndRejectExtra(args);
    if (!modeResult.ok) return modeResult;

    const stored = await world.store.readCache();
    const status = cacheStatus(stored, world.clock.now().getTime(), CACHE_DISPLAY_PATH);
    return ok(formatCacheStatusLines(status, modeResult.value));
  },
};

/** Domain command: `cache-clear [--text[=true|false]]`. */
export const cacheClearCmd: Command = {
  kind: "domain",
  usage: "cache-clear [--text[=true|false]]",
  summary: "clear the local Metadata Cache idempotently (CA-4)",
  run: async (args, world) => {
    const modeResult = parseModeAndRejectExtra(args);
    if (!modeResult.ok) return modeResult;

    const stored = await world.store.readCache();
    const deleted = await world.store.deleteCache();
    if (!deleted.ok) {
      return err(`[${deleted.error.exitCode}/${deleted.error.code}] ${deleted.error.message}`);
    }

    const result = clearMetadataCache(stored);
    return ok(formatCacheClearLines(result, modeResult.value));
  },
};

/** Domain command: `cache-get <type> <id> [--text[=true|false]]`. */
export const cacheGetCmd: Command = {
  kind: "domain",
  usage: "cache-get <type> <id> [--text[=true|false]]",
  summary: "look up a <type>:<id> Cache Entry, honoring 30-day TTL and sliding LRU (CA-1, CA-2)",
  run: async (args, world) => {
    const positionals: string[] = [];
    let mode: OutputMode = "json";
    for (const token of args) {
      if (token === "--text" || token === "--text=true") {
        mode = "text";
        continue;
      }
      if (token === "--text=false") {
        mode = "json";
        continue;
      }
      if (token.startsWith("--text=")) {
        return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
      }
      if (token.startsWith("--")) {
        return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
      }
      positionals.push(token);
    }

    const rawType = positionals[0];
    const id = positionals[1];
    if (rawType === undefined || id === undefined || !isEntityType(rawType) || positionals.length > 2) {
      return err(`[1/INVALID_ARGUMENT] Usage: ${cacheGetCmd.usage}`);
    }

    const stored = await world.store.readCache();
    const data = stored.kind === "present" ? stored.data : EMPTY_METADATA_CACHE;
    const lookup = readCacheEntry(data, rawType, id, world.clock.now().getTime());
    const key = cacheKey(rawType, id);

    if (!lookup.hit) {
      return ok(mode === "text" ? [`Miss: ${key}`] : [JSON.stringify({ hit: false, key })]);
    }

    await world.store.writeCache(lookup.nextData);
    return ok(
      mode === "text" ? [`Hit: ${key} -> ${formatSummaryText(lookup.summary)}`] : [JSON.stringify(lookup.summary)],
    );
  },
};

/** Domain command: `cache-put <type> <id> <name> [extra1] [extra2]`. */
export const cachePutCmd: Command = {
  kind: "domain",
  usage: "cache-put <type> <id> <name> [extra1] [extra2]",
  summary: "store an Item Summary under <type>:<id> with LRU eviction and best-effort flush (CA-1, CA-2)",
  run: async (args, world) => {
    const [rawType, id, name, extra1, extra2] = args;
    if (rawType === undefined || id === undefined || name === undefined || !isEntityType(rawType)) {
      return err(`[1/INVALID_ARGUMENT] Usage: ${cachePutCmd.usage}`);
    }

    let summary: ItemSummary;
    switch (rawType) {
      case "track":
        summary = { type: "track", id, name, artist: extra1 ?? "unknown", album: extra2 ?? "unknown" };
        break;
      case "album":
        summary = { type: "album", id, name, artist: extra1 ?? "unknown" };
        break;
      case "artist":
        summary = { type: "artist", id, name };
        break;
      case "playlist":
        summary = { type: "playlist", id, name, owner: extra1 ?? "unknown" };
        break;
      case "show":
        summary = { type: "show", id, name, publisher: extra1 ?? "unknown" };
        break;
      case "episode":
        summary = { type: "episode", id, name, show: extra1 ?? "unknown" };
        break;
      case "audiobook":
        summary = { type: "audiobook", id, name, authors: extra1 ?? "unknown" };
        break;
      default:
        return rawType satisfies never;
    }

    const stored = await world.store.readCache();
    const data = stored.kind === "present" ? stored.data : EMPTY_METADATA_CACHE;
    const nextData = putCacheEntry(data, summary, world.clock.now().getTime());
    // Best-effort flush: swallow write errors so commands never fail due to cache disk issues (D48, I8).
    await world.store.writeCache(nextData);

    return ok([
      JSON.stringify({
        stored: true,
        key: cacheKey(rawType, id),
        entries: Object.keys(nextData.entries).length,
      }),
    ]);
  },
};
