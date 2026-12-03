# Spec: 01 — Cache Core, Status & Clear

**Journey:** [Metadata Cache](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Scenario:** [`scenarios/cache/01-cache-core.txt`](../../../../../scenarios/cache/01-cache-core.txt)  
**Covers:** `@CA-1`, `@CA-2`, `@CA-3`, `@CA-4`

## Scope

### In
- `src/cache/nouns.ts`: `CACHE_SCHEMA_VERSION` (`2`), `CACHE_MAX_ENTRIES` (`500`), `CACHE_TTL_DAYS` (`30`), `CACHE_TTL_MS`, `EMPTY_METADATA_CACHE`, `CacheKey`, `CacheEntry`, `MetadataCache`, `StoredCacheRead`, `CacheStatus`, `CacheClearResult`, `CacheErrorCode`, `CacheError`, `CacheLookupResult`.
- `src/cache/ports.ts`: `ReadMetadataCache`, `WriteMetadataCache`, `DeleteMetadataCache`, `Now`.
- `src/cache/queries.ts`: `cacheKey(type, id)` and `cacheStatus(stored, nowMs, path)` (pure derived queries; never fail or write).
- `src/cache/verbs.ts`: `parseStoredCache(raw)`, `getCacheEntry(data, type, id, nowMs)`, `putCacheEntry(data, summary, nowMs, maxEntries?)`, `clearCache(stored)` (pure domain verbs returning values or `Result`).
- `src/cache/format.ts`: `formatCacheStatusLines(status, mode)` and `formatCacheClearLines(result, mode)` with full JSON and `--text` parity (`D1`, `I1`).
- `src/integrations/local-store/mock.ts`: in-memory `cache.json` slot (`missing` / `corrupted` / `present` with `mode: "0600"`), write counter, write-fail & delete-fail injection, and `inspectCache()`.
- `cli/commands/cache.ts`, `cli/commands/store.ts`, `cli/commands/index.ts`: domain commands `cache-status`, `cache-clear`, `cache-get`, `cache-put` and world commands `store inspect-cache`, `store corrupt-cache`, `store cache-write-fail`, `store cache-delete-fail`, `store seed-cache-lru`.

### Out
- Wiring cached enrichment, passive single-item read population, and `--no-cache` bypass into playback, playlists, and catalog harness commands (Slice 02).
- Real filesystem `real-cache.ts`, global `--no-cache` flag in `src/cli.ts`, production `src/commands/cache.ts`, `src/formatters.ts`, `docs/commands.md`, and legacy `src/cache.ts` cleanup (Slice 03).

## Vocabulary

- **Metadata Cache**, **Cache Key** *(derived)*, **Cache Entry**, **Cache Status** *(derived)*, **Item Summary**, **check cache status**, **clear cache**, **get cache entry**, **put cache entry**

## What it reads and writes

| Payload | Shape |
|---|---|
| `CacheKey` | `` `${EntityType}:${string}` `` |
| `CacheEntry` | `{ readonly summary: ItemSummary; readonly cachedAt: number; readonly accessedAt: number }` |
| `MetadataCache` | `{ readonly version: 2; readonly entries: Readonly<Record<string, CacheEntry>> }` |
| `StoredCacheRead` | `{ readonly kind: "missing" } \| { readonly kind: "corrupted"; readonly reason: string } \| { readonly kind: "present"; readonly data: MetadataCache }` |
| `CacheStatus` | `{ readonly status: "ready" \| "empty" \| "corrupted"; readonly entries: number; readonly expired_entries: number; readonly max_entries: number; readonly ttl_days: number; readonly path: string }` |
| `CacheClearResult` | `{ readonly status: "cleared"; readonly cleared_entries: number }` |
| `CacheError` | `{ readonly exitCode: 1 \| 3; readonly code: "INVALID_ARGUMENT" \| "API_ERROR"; readonly message: string }` |
| `CacheLookupResult` | `{ readonly hit: true; readonly summary: ItemSummary; readonly nextData: MetadataCache } \| { readonly hit: false; readonly data: MetadataCache }` |

## Queries (`src/cache/queries.ts`)

| Function | Definition |
|---|---|
| `cacheKey(type, id)` | Builds the namespaced `<type>:<id>` key for any `EntityType` (`D8`, `I4`). |
| `cacheStatus(stored, nowMs, path)` | Derives `CacheStatus` from `StoredCacheRead` and `nowMs`: `missing` → `status: "empty"` (`entries: 0`, `expired_entries: 0`); `corrupted` → `status: "corrupted"` (`entries: 0`, `expired_entries: 0`); `present` → `status: entries === 0 ? "empty" : "ready"`, counting `expired_entries` where `nowMs - entry.cachedAt >= CACHE_TTL_MS` (`D8`, `D47`, `D48`, `D49`). |

## Verbs (`src/cache/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `parseStoredCache(raw)` | Validates raw JSON text via `JSON.parse` + Zod v2 schema (`version: 2`, `<type>:<id>` entries with valid `ItemSummary`, finite `cachedAt` & `accessedAt`); rejects invalid JSON, wrong version (including legacy v1), or invalid entry shapes (D5, D48). | `{ kind: "corrupted", reason }` *(as `StoredCacheRead`)* |
| `getCacheEntry(data, type, id, nowMs)` | Looks up `cacheKey(type, id)` in `data`. If missing or `nowMs - entry.cachedAt >= CACHE_TTL_MS` (fixed 30-day TTL), returns `{ hit: false, data }`. Otherwise returns `{ hit: true, summary: entry.summary, nextData }` with `accessedAt: nowMs` updated (sliding LRU) and `cachedAt` unchanged (D8, D48, D50, I4). | *(never fails; miss returns `hit: false`)* |
| `putCacheEntry(data, summary, nowMs, maxEntries = 500)` | Inserts/overwrites `cacheKey(summary.type, summary.id)` with `{ summary, cachedAt: nowMs, accessedAt: nowMs }` and evicts the entries with the lowest `accessedAt` when count exceeds `maxEntries` (D8, D48, D50, I4). | *(pure update)* |
| `clearCache(stored)` | Computes idempotent `CacheClearResult`: `cleared_entries` is `Object.keys(stored.data.entries).length` when `present`, and `0` when `missing` or `corrupted` (D8, D48). | *(delete failures come from `DeleteMetadataCache` port as `API_ERROR`)* |

## Harness

| Command | Kind | What it does |
|---|---|---|
| `cache-status [--text[=true\|false]]` | domain | Reads `StoredCacheRead` from `local-store`, computes `cacheStatus(stored, clock.now(), "~/.spotify-cli/cache.json")`, prints JSON or `--text`. Rejects unknown flags or extra positionals with `[1/INVALID_ARGUMENT]`. |
| `cache-clear [--text[=true\|false]]` | domain | Reads `StoredCacheRead`, calls `local-store.deleteCache()`, computes `clearCache(stored)`, prints JSON or `--text`. Surfaces OS delete errors as `[3/API_ERROR]`. Rejects unknown flags or extra positionals with `[1/INVALID_ARGUMENT]`. |
| `cache-get <type> <id> [--text[=true\|false]]` | domain | Reads cache (degrading `missing`/`corrupted` to empty), runs `getCacheEntry`, flushes updated `accessedAt` on hit (best-effort), and prints hit/miss result. |
| `cache-put <type> <id> <name> [extra1] [extra2]` | domain | Reads cache (degrading `missing`/`corrupted` to empty), builds `ItemSummary`, runs `putCacheEntry`, flushes atomically at `0o600` (swallowing flush failure best-effort), and prints `{ stored: true, key, entries }`. |
| `store inspect-cache` | world | Prints cache file state (`cache=missing\|present\|corrupted mode=0600\|none entries=<n> writes=<w>`). |
| `store corrupt-cache` | world | Corrupts `cache.json` with invalid JSON. |
| `store cache-write-fail` | world | Makes the next `writeCache` fail (verifying best-effort flush swallowing). |
| `store cache-delete-fail` | world | Makes the next `deleteCache` fail with `API_ERROR` (verifying OS delete failure). |
| `store seed-cache-lru <count>` | world | Seeds `<count>` sequential artist entries into `cache.json` at `clock.now() + i` so LRU eviction past 500 can be tested concisely in scenarios. |

## Placeholders

None — all Metadata Cache rules (`D1`, `D5`, `D6`, `D8`, `D12`, `D13`, `D47`–`D50`, `I1`, `I4`, `I7`, `I8`, `I10`) are decided.

## Tests

- `src/cache/cache.test.ts`: pure unit tests covering `cacheKey`, `parseStoredCache` (v2 valid, bad JSON, wrong version v1, malformed entry), `getCacheEntry` (hit updates `accessedAt` not `cachedAt`, miss on `<type>:<id>` mismatch, miss at exact 30-day boundary `cachedAt + 30d`), `putCacheEntry` (overwrite, `<type>:<id>` isolation, LRU eviction past 500 keeping recently accessed oldest entry), `cacheStatus` (`empty`, `ready`, `expired_entries`, `corrupted`), `clearCache`, and JSON/`--text` formatters.
- `scenarios/cache/01-cache-core.txt`: end-to-end harness acceptance scenario replayed by `bun run harness run scenarios` and `bun test`.

## Done when

- `bun run lint`, `bun run typecheck`, `bun test`, and `bun run harness run scenarios/cache` all pass.
- `@CA-1`–`@CA-4` hold in unit tests and `scenarios/cache/01-cache-core.txt`.
