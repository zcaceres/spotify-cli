# Metadata Cache: Acceptance Criteria

A **Human Listener** or **Agent / Script** uses the local **Metadata Cache** (`~/.spotify-cli/cache.json`) to speed up
mutation enrichment across all 7 Spotify entity types without stale collisions, recovers transparently from expired or
corrupted cache files, inspects **Cache Status** (`cache status`), clears the cache idempotently (`cache clear`), and
bypasses cache reads and writes cleanly with `--no-cache`. Planned and built slice by slice ([plan](plan.md)).

Rules that hold whichever journey is involved, and the decisions (D#), questions (U#) and invariants (I#) cited here,
are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md). These criteria say what Human Listeners and Agents / Scripts can
do and see; they cite rules rather than restate them. Built slices are recorded in [plan](plan.md), verified by
`scenarios/cache/` and [runbook](runbook.md).

Each criterion is one or more Gherkin scenarios tagged with its id (`@CA-1`) and the decisions, questions and
invariants it cites. Scenarios that share an id make up one criterion.

## Steps

1. **Store, Retrieve & Evict Cache Entries.** The system stores **Cache Entries** keyed by `<type>:<id>` with sliding LRU eviction at 500 entries and atomic `0o600` writes flushed at most once per command.
2. **Expire Stale Entries & Recover from Corruption.** Entries older than the fixed 30-day TTL are treated as misses; corrupt or unsupported-version cache files degrade cleanly to an empty cache on reads, and flush failures are swallowed best-effort.
3. **Check Cache Status (`cache status`).** The actor inspects **Cache Status** (`ready`, `empty`, or `corrupted`, plus counts, limits, TTL, and path) with exit `0` and JSON/`--text` parity.
4. **Clear Metadata Cache (`cache clear`).** The actor purges `cache.json` idempotently in JSON or `--text` mode, failing with `API_ERROR` only on OS delete refusal.
5. **Warm & Reuse Cache Across Commands.** Direct single-item reads, search-then-act, and mutation enrichment populate and reuse fresh cached **Item Summaries** without redundant Spotify metadata lookups.
6. **Bypass Cache with `--no-cache`.** Passing global `--no-cache` skips both reading and writing `cache.json` (zero cache disk I/O), while invalid `--no-cache=<value>` fails fast client-side.

## 1. Store, Retrieve & Evict Cache Entries

```gherkin
@CA-1 @D5 @D8 @I4 @I10
Scenario: Store and retrieve Cache Entries by <type>:<id> with sliding LRU eviction and atomic 0600 writes
  Given a fresh Metadata Cache with zero entries
  When Item Summaries are stored for distinct entity types sharing the same ID and across more than 500 entries
  Then entries are isolated by <type>:<id> without overwriting each other (D8, I4)
  And reading a fresh entry updates its accessedAt timestamp for sliding LRU without resetting cachedAt (D8)
  And entries exceeding 500 evict the least-recently-accessed entries first (D8)
  And flushing persists version 2 JSON atomically with 0o600 permissions at most once per command (D8, I4)
```

## 2. Expire Stale Entries & Recover from Corruption

```gherkin
@CA-2 @D5 @D8 @I4 @I8
Scenario: Expire entries after fixed 30-day TTL and degrade cleanly on corrupt or unwritable cache files
  Given a Metadata Cache containing a stored entry whose cachedAt is 30 days or older (even if read earlier)
  When a lookup checks the cache
  Then the expired entry is treated as a miss so fresh metadata is fetched from Spotify (D8, I4)

@CA-2 @D5 @D8 @I8
Scenario: Corrupt or unsupported-version cache files and flush failures never fail commands
  Given cache.json contains invalid JSON or an unsupported schema version, or disk flush fails
  When a command reads from or flushes to the Metadata Cache
  Then reads degrade cleanly to an empty cache and subsequent successful flushes rewrite version 2 at 0o600 (D5, D8)
  And a failed disk flush never fails an already-succeeded Spotify command (D8, I8)
```

## 3. Check Cache Status (`cache status`)

```gherkin
@CA-3 @D1 @D6 @D8 @D13 @I1 @I4 @I7
Scenario: Inspect Cache Status across empty, ready (with fresh/expired counts), and corrupted states
  Given cache.json is missing, populated with fresh and expired entries, or corrupted
  When the actor runs cache status in JSON or --text mode
  Then the command exits 0 with status (empty, ready, or corrupted), entries, expired_entries, max_entries, ttl_days, and path in JSON and --text parity (D1, D8, I1)

@CA-3 @D13 @I7
Scenario: Reject unsupported flags or extra positional arguments on cache status
  Given the actor passes an unknown flag or unexpected positional argument to cache status
  When the actor runs cache status
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D13, I7)
```

## 4. Clear Metadata Cache (`cache clear`)

```gherkin
@CA-4 @D1 @D6 @D8 @D12 @D13 @I1 @I7
Scenario: Clear Metadata Cache idempotently across ready, empty, and corrupted states
  Given cache.json is populated, already missing, or corrupted
  When the actor runs cache clear in JSON or --text mode
  Then cache.json is deleted and stdout emits status "cleared" and cleared_entries (0 when missing or corrupted) with exit 0 and JSON and --text parity (D1, D8, D12, I1)

@CA-4 @D8 @D9 @D13
Scenario: Surface OS delete failure on cache clear and reject unsupported args
  Given deleting an existing cache.json file fails at the filesystem boundary
  When the actor runs cache clear
  Then the command fails with ExitCode.API (3) and ErrorCode.API_ERROR (D8)
  And running cache clear with an unknown flag or extra positional argument fails with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D13, I7)
```

## 5. Warm & Reuse Cache Across Commands

```gherkin
@CA-5 @D8 @D12 @I4 @I8
Scenario: Direct single-item reads and search-then-act warm the cache so subsequent mutations skip metadata lookups
  Given an authenticated session with an empty Metadata Cache
  When the actor runs a direct single-item read (e.g. track, album, artist, show, episode, audiobook, playlist) or a search-then-act mutation
  Then the read hits Spotify live and passively stores its Item Summary in cache.json (D8, I4)
  And a subsequent mutation targeting the same entity enriches items from the warm cache with zero extra Spotify metadata lookup calls (D8, D12, I8)
  And after advancing Clock past 30 days, a subsequent mutation treats the entry as expired and re-fetches metadata from Spotify (D8, I4)
```

## 6. Bypass Cache with `--no-cache`

```gherkin
@CA-6 @D8 @D13 @I4 @I7
Scenario: Global --no-cache skips both cache reads and cache writes
  Given a warm Metadata Cache and an active command that reads or enriches metadata
  When the actor passes --no-cache or --no-cache=true
  Then the command performs zero reads from and zero writes to cache.json, fetching live metadata from Spotify (D8, I4)
  When the actor passes --no-cache=false
  Then normal Metadata Cache behavior remains enabled (D8, D13, I7)
  When the actor passes an invalid --no-cache=<value>
  Then the CLI fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before running any command (D8, D13, I7)
```
