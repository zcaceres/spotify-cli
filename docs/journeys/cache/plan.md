# Plan: Metadata Cache

How the **Metadata Cache** journey is built. What it must do is in [acceptance criteria](acceptance-criteria.md);
decisions and invariants live in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md).

## Sources

- [Metadata Cache domain](../../../src/cache/verbs.ts) & [real filesystem adapter](../../../src/integrations/local-store/real-cache.ts) (replacing superseded legacy `src/cache.ts` and `src/resolve.ts`).
- [Shared ItemSummary & entity types](../../../src/shared/entity.ts).
- [Local store mock](../../../src/integrations/local-store/mock.ts).
- [CLI flag parser](../../../src/cli.ts).
- Design session (2026-11-30): updated `D8` & `I4` (30-day TTL + pure `--no-cache` bypass), recorded `D47`–`D49`.

## Contexts, verbs and queries

The `src/cache/` bounded context owns the pure LRU/TTL Metadata Cache rules, Zod v2 deserialization, and derived
`CacheStatus` query. Callers (`cli/commands/*`, `src/commands/*`) link `src/cache/` with `src/integrations/local-store/`
and `src/integrations/spotify-api/` at the edges without cross-context imports.

| Context | Nouns | Verbs | Queries | Harness commands |
|---|---|---|---|---|
| `src/cache/` | `CacheKey`, `CacheEntry`, `MetadataCacheData`, `StoredCacheRead`, `CacheStatus`, `CacheClearResult`, `CacheError`, `CacheLookupResult` | `parseStoredCache`, `readCacheEntry`, `putCacheEntry`, `putCacheEntries`, `extractNoCacheFlag`, `clearMetadataCache` | `cacheStatus`, `cacheKey` | `cache-status`, `cache-clear`, `cache-get`, `cache-put` |
| `src/shared/` | `EntityType`, `ItemSummary`, `OutputMode` | — | — | *(reused across all cached summaries)* |

## External systems

Every system outside ours is mocked in `src/integrations/<system>/`; world commands make it do what the journey needs.

| System | What we need from it | World commands |
|---|---|---|
| `local-store` | Read raw `cache.json` (missing, present, corrupted), write `cache.json` atomically (`0o600` in `0o700` dir, counting writes and simulating write failure), and delete `cache.json` (simulating OS delete failure) | `store corrupt-cache`, `store cache-write-fail`, `store cache-delete-fail`, `store inspect-cache`, `store cache-io`, `store seed-cache-lru` |
| `clock` | Current Unix ms for `cachedAt` (fixed 30-day TTL) and `accessedAt` (sliding LRU) | `clock`, `clock advance <duration>` |
| `spotify-api` | Metadata lookups during enrichment and live single-item reads, plus API call counting to prove cache hits skip lookups | `spotify calls`, `spotify clear-queries`, `spotify queries` |

## Slices

Each slice is one capability, wired through every part of the system (harness commands, verbs, queries, ports, mocks)
with a scenario. The first is the **tracer bullet**: the narrowest path a user would recognize, and nothing else.

### Done

1. **01: Cache Core, Status & Clear** *(tracer bullet)* — `src/cache/` pure domain (`nouns.ts`, `queries.ts`, `verbs.ts`, `ports.ts`, `format.ts`) implementing v2 `<type>:<id>` Zod parsing, 500-entry sliding LRU eviction, fixed 30-day TTL expiry, derived `cacheStatus`, and idempotent `clearMetadataCache`; `local-store` mock cache state (`0o600`, write counter, corruption/write-fail/delete-fail injection); harness commands (`cache-status`, `cache-clear`, `cache-get`, `cache-put`, `store inspect-cache`, `store corrupt-cache`, `store cache-write-fail`, `store cache-delete-fail`, `store seed-cache-lru`). Covers `CA-1`, `CA-2`, `CA-3`, `CA-4`. ([spec](specs/01-cache-core/spec.md))
2. **02: Cached Enrichment, Passive Reads & `--no-cache`** — Wire `src/cache/` into harness playback, playlist, and catalog commands so single-item reads passively populate `cache.json`, mutation enrichment reuses fresh entries without Spotify lookups, entries expire after `clock advance 30d`, flush failures are swallowed best-effort, and `--no-cache[=true|false]` performs a pure zero-I/O bypass. Covers `CA-1`, `CA-2`, `CA-5`, `CA-6`. ([spec](specs/02-cached-enrichment-and-bypass/spec.md))
3. **03: Production CLI Wiring & Legacy Cleanup** — Real `src/integrations/local-store/real-cache.ts` (`0o600`/`0o700` atomic rename), global `--no-cache[=true|false]` in `src/cli.ts`, `src/commands/cache.ts` (`cache status`, `cache clear`) + registry + `src/formatters.ts`, cached enrichment & passive reads wired into `src/commands/{player,playlists,catalog}.ts`, updated `docs/commands.md`, and removal of unused legacy `src/cache.ts` / `src/resolve.ts` (and their legacy tests if superseded). Covers `CA-1`–`CA-6`. ([spec](specs/03-cli-wiring/spec.md))

### Next

*(None — all slices for Metadata Cache are complete.)*

## Deferred

- Caching full read payloads (`Track`, `Album`, `Playlist`, etc.) to skip live `GET` calls — direct single-item reads always hit Spotify live (`D47`).
- Configurable `--cache-ttl` or `--cache-max-entries` flags — fixed 30-day TTL and 500-entry LRU per `D8`.
- Cross-process cache file locking — atomic temp-file rename (last-write-wins, `0o600`) avoids stale lockfile hazards (`D8`, `D15`).
