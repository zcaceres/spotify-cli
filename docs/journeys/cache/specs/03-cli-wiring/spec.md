# Spec: 03 — Production CLI Wiring & Legacy Cleanup

**Journey:** [Metadata Cache](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Covers:** `@CA-1`, `@CA-2`, `@CA-3`, `@CA-4`, `@CA-5`, `@CA-6`

## Scope

### In
- `src/integrations/local-store/real-cache.ts` & `real-cache.test.ts`:
  - `createRealCacheStore(options?)`: filesystem-backed `ReadMetadataCache`, `WriteMetadataCache`, `DeleteMetadataCache` against `~/.spotify-cli/cache.json` (overridable in tests per `I10`), atomic temp-file rename with `0o600` permissions inside a `0o700` dir, `parseStoredCache` Zod v2 validation on load, idempotent delete returning `API_ERROR` on non-`ENOENT` OS failures (`CA-1`, `CA-2`, `CA-4`, `D5`, `D8`, `D48`, `I4`, `I10`).
  - `createCacheSession(ports, bypass)`: per-command cache runtime (lazy single read, degrading `missing`/`corrupted` to empty, single best-effort flush per command swallowing write errors, pure zero-I/O bypass when `bypass` is `true`, and `rememberCacheSummaries` helper).
- `src/cli.ts` & `src/cli.test.ts`:
  - Extend `extractGlobalFlags(rawArgv)` to extract and validate `--no-cache[=true|false]` via `extractNoCacheFlag` (`src/cache/verbs.ts`), throwing `argsError(..., ErrorCode.INVALID_ARGUMENT)` on invalid values (`CA-6`, `D13`, `D47`, `I7`).
  - Pass `noCache` on `ParsedArgs` cleanly to every command handler (zero global mutable state).
- `src/commands/cache.ts`, `src/commands/cache.test.ts`, `src/commands/index.ts`, & `src/formatters.ts`:
  - `createCacheCommands(overrides?)` implementing `spotify cache status` and `spotify cache clear` with strict rejection of unknown flags/extra positionals, JSON/`--text` parity (`formatCacheStatus`, `formatCacheClear`), and OS delete error surfacing as `API_ERROR` (`CA-3`, `CA-4`, `D1`, `D6`, `D13`, `D47`–`D49`, `I1`, `I7`).
  - Register `"cache status"` and `"cache clear"` in `src/commands/index.ts`.
- `src/commands/player.ts`, `src/commands/playlists.ts`, `src/commands/catalog.ts` (and their tests):
  - Inject `createCacheSession` in command deps (defaulting to `createRealCacheStore()` in production; mocked in unit tests so tests never touch `~/.spotify-cli/`, `I10`).
  - Wire passive single-item reads, search-then-act population, `playlist update --name` in-place refresh, and cache-first mutation enrichment honoring `args.noCache === true` across all playback, playlist, and catalog commands (`CA-1`, `CA-2`, `CA-5`, `CA-6`, `D8`, `D47`, `D48`, `I4`, `I8`).
- Legacy cleanup & documentation:
  - Update `src/config.ts` to re-export `CACHE_MAX_ENTRIES`.
  - Delete unused legacy `src/cache.ts`, `src/cache.test.ts`, `src/resolve.ts`, and `src/resolve.test.ts`.
  - Document `cache status`, `cache clear`, and global `--no-cache` in `docs/commands.md`.

### Out
- Live Spotify account by-hand checks (documented in `docs/journeys/cache/runbook.md`).

## Vocabulary

- **Metadata Cache**, **Cache Key** *(derived)*, **Cache Entry**, **Cache Status** *(derived)*, **Item Summary**, **check cache status**, **clear cache**, **get cache entry**, **put cache entry** (`D50`)

## Placeholders

None — all Metadata Cache rules (`D1`, `D5`, `D6`, `D8`, `D12`, `D13`, `D47`–`D50`, `I1`, `I4`, `I7`, `I8`, `I10`) are decided.

## Tests

- `src/integrations/local-store/real-cache.test.ts`: real filesystem tests in isolated `mkdtemp` directories (`I10`) verifying `0o600`/`0o700` permissions, v2 round-trip, corrupt JSON and legacy v1 rejection, idempotent delete, non-`ENOENT` OS delete error, single-flush batching, best-effort flush error swallowing, and pure `--no-cache` zero-I/O bypass.
- `src/commands/cache.test.ts`: `cache status` (`empty`, `ready` with expired count, `corrupted`, invalid arg rejection) and `cache clear` (idempotent across `ready`/`empty`/`corrupted`, OS delete error -> `API_ERROR`, invalid arg rejection).
- `src/cli.test.ts`: global `--no-cache`, `--no-cache=true`, `--no-cache=false`, `--` stop-parsing, invalid `--no-cache=<value>`, and `cache status` / `cache clear` subcommand resolution.
- `src/commands/player.test.ts`, `src/commands/playlists.test.ts`, `src/commands/catalog.test.ts`: verify warm cache skips Spotify lookups, passive reads warm cache, and `--no-cache` performs zero cache I/O without touching `~/.spotify-cli/`.

## Done when

- `bun run lint`, `bun run typecheck`, `bun test`, `bun run harness run scenarios`, and `bun run docs:build` all pass.
- Legacy `src/cache.ts`, `src/cache.test.ts`, `src/resolve.ts`, and `src/resolve.test.ts` are removed.
- `@CA-1`–`@CA-6` hold in both harness scenarios and production CLI unit/integration tests.
