# Spec: 02 — Cached Enrichment, Passive Reads & `--no-cache`

**Journey:** [Metadata Cache](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Scenario:** [`scenarios/cache/02-cached-enrichment-and-bypass.txt`](../../../../../scenarios/cache/02-cached-enrichment-and-bypass.txt)  
**Covers:** `@CA-1`, `@CA-2`, `@CA-5`, `@CA-6`

## Scope

### In
- `src/cache/verbs.ts`: pure `putCacheEntries(data, summaries, nowMs, maxEntries?)` batch-insert verb and pure `extractNoCacheFlag(args)` global flag parser (`--no-cache`, `--no-cache=true`, `--no-cache=false`, honoring `--`, rejecting invalid `--no-cache=<value>` with `INVALID_ARGUMENT`).
- `cli/world.ts` & `cli/session.ts`: optional per-invocation `noCache` flag on `World`; strip and validate global `--no-cache[=true|false]` in `cli/session.ts` before dispatching any domain command (`CA-6`, `D13`, `D47`, `I7`).
- `cli/cache-session.ts`: thin harness-level cache session linking `src/cache/` with `world.store` and `world.clock` — lazy single read per command, degrading `missing`/`corrupted` to empty, single best-effort flush per command (swallowing write failures), and pure zero-I/O bypass when `world.noCache` is `true` (`CA-1`, `CA-2`, `CA-5`, `CA-6`, `D8`, `D47`, `D48`, `I4`, `I8`).
- `cli/commands/store.ts`: `store cache-io` world command printing `reads=<r> writes=<w>` to prove single-flush batching and `--no-cache` zero-I/O guarantees.
- `cli/commands/playback.ts`, `cli/commands/playlists.ts`, `cli/commands/catalog.ts`:
  - Passive single-item read population (`track`, `track-find`, `album`, `artist`, `show`, `episode`, `audiobook`, `playlist`, `playlist-create`, and in-place name refresh on `playlist-update` if cached).
  - Passive search-then-act population across playback, playlists, and catalog commands.
  - Cache-first mutation enrichment (`play`, `queue-add`, `playlist-add`, `playlist-replace`, `playlist-remove`, and library/follow mutations) flushing at most once per command.
- Existing cold-lookup-failure assertions in `scenarios/playback/03-play-and-queue-add.txt`, `scenarios/playlists/03-playlist-item-mutations.txt`, and `scenarios/catalog-library/03-library-and-follow-management.txt`: clear cache or pass `--no-cache` before `spotify lookup-fail` on previously warmed track IDs so they continue testing cold Spotify metadata lookup failures (`D8`, `D47`).

### Out
- Real filesystem persistence (`real-cache.ts`), global `--no-cache` in `src/cli.ts`, production `src/commands/cache.ts`, `src/formatters.ts`, `docs/commands.md`, and legacy `src/cache.ts`/`src/resolve.ts` cleanup (Slice 03).

## Vocabulary

- **Metadata Cache**, **Cache Key** *(derived)*, **Cache Entry**, **Cache Status** *(derived)*, **Item Summary**, **check cache status**, **clear cache**, **get cache entry**, **put cache entry** (`D50`)

## Verbs (`src/cache/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `putCacheEntries(data, summaries, nowMs, maxEntries = 500)` | Applies `putCacheEntry` across `summaries` in order, returning updated `MetadataCache` with sliding LRU capped at `maxEntries` (`D8`, `D48`, `D50`, `I4`). | *(pure update)* |
| `extractNoCacheFlag(args)` | Scans `args` before `--`, stripping `--no-cache` / `--no-cache=true` (`noCache: true`) and `--no-cache=false` (`noCache: false`), leaving other tokens intact (`D13`, `D47`, `I7`). | `{ exitCode: 1, code: "INVALID_ARGUMENT", message: "Invalid value for --no-cache: <value>" }` |

## Harness

| Command | Kind | What it does |
|---|---|---|
| `<domain-command> [--no-cache[=true\|false]]` | domain | Global flag stripped and validated by `cli/session.ts` before domain dispatch; `true` skips all cache reads and writes (zero cache I/O), `false` keeps normal caching, invalid value fails fast with `[1/INVALID_ARGUMENT]`. |
| `store cache-io` | world | Prints `reads=<r> writes=<w>` showing cumulative `cache.json` read/write counts in `local-store`. |

## Placeholders

None — all rules (`D8`, `D12`, `D13`, `D47`–`D50`, `I4`, `I7`, `I8`) are decided.

## Tests

- `src/cache/cache.test.ts`: pure unit tests for `putCacheEntries` and `extractNoCacheFlag` (`--no-cache`, `--no-cache=true`, `--no-cache=false`, `--` stop-parsing, invalid value).
- `scenarios/cache/02-cached-enrichment-and-bypass.txt`: end-to-end harness scenario covering passive read warming (`track`), warm mutation enrichment with 0 Spotify lookup calls (`queue-add`, `track-save`), multi-item batch single-flush (`playlist-add`), search-then-act warming (`artist-follow` -> `artist-unfollow`), 30-day TTL expiry re-fetch (`clock advance 30d`), best-effort flush-error swallowing, and pure `--no-cache` zero-I/O bypass plus `--no-cache=false` and invalid `--no-cache=bogus`.

## Done when

- `bun run lint`, `bun run typecheck`, `bun test`, and `bun run harness run scenarios` all pass.
- `@CA-1`, `@CA-2`, `@CA-5`, and `@CA-6` hold in unit tests and `scenarios/cache/02-cached-enrichment-and-bypass.txt`.
