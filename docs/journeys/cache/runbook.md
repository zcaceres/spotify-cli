# Runbook: Metadata Cache

How a person, or an agent, walks the journey by hand: what needs eyes, a real filesystem, or a judgment call.
Everything that can be scripted is a scenario, listed below; the [acceptance criteria](acceptance-criteria.md) each step
shows are in brackets.

## Before you start

```bash
bun install
bun run harness        # interactive; type help
```

Every external system is mocked in memory and starts from its fixtures; `reset` starts again.

## Scenarios

| Scenario | Shows |
|---|---|
| `scenarios/cache/01-cache-core.txt` | `<type>:<id>` isolation, sliding LRU eviction past 500 entries, fixed 30-day TTL expiry, `cache-status` (`empty`/`ready`/`corrupted`), idempotent `cache-clear`, corrupt-file degradation, flush-error swallowing, and OS delete-error surfacing [CA-1, CA-2, CA-3, CA-4] |
| `scenarios/cache/02-cached-enrichment-and-bypass.txt` | Passive single-item read and search-then-act warming, warm mutation enrichment skipping Spotify lookups, single-flush batching, 30-day TTL re-fetch, flush-error swallowing, and pure `--no-cache[=true\|false]` zero-I/O bypass [CA-1, CA-2, CA-5, CA-6] |

```bash
bun run harness run scenarios/cache
```

## By hand

### 1. Real filesystem permissions & live CLI smoke checks (after Slice 03 CLI wiring)

1. Run `spotify cache clear --text` then `spotify cache status --text` against a logged-in account.
   - Verify `cache status` exits `0` showing `empty` and `0 / 500` entries. [CA-3, CA-4]
2. Run `spotify track 4cOdK2wGLETKBW3PvgPWqT --text`, then `spotify cache status --text` and `stat -f '%Lp' ~/.spotify-cli/cache.json` (macOS) / `stat -c '%a' ~/.spotify-cli/cache.json` (Linux).
   - Verify `~/.spotify-cli/cache.json` exists with `600` permissions, `version: 2`, and `1` cached track entry. [CA-1, CA-3, CA-5]
3. Run `spotify track save 4cOdK2wGLETKBW3PvgPWqT --no-cache --text` after clearing the cache, then `spotify cache status --text`.
   - Verify `cache.json` was neither read nor created (`status: "empty"`). [CA-6]
4. Corrupt `~/.spotify-cli/cache.json` with `echo '{bad' > ~/.spotify-cli/cache.json`, run `spotify cache status --text`, then `spotify cache clear --text`.
   - Verify `cache status` exits `0` with `corrupted`, and `cache clear` exits `0` with `cleared_entries: 0`. [CA-2, CA-3, CA-4]
