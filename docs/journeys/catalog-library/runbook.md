# Runbook: Catalog & Library

How a person, or an agent, walks the journey by hand: what needs eyes, a browser, a real sandbox or a judgment
call. Everything that can be scripted is a scenario, listed below; the [acceptance criteria](acceptance-criteria.md)
each step shows are in brackets.

## Before you start

```bash
bun install
bun run harness        # interactive; type help
```

Every external system is mocked in memory and starts from its fixtures; `reset` starts again.

## Scenarios

| Scenario | Shows |
|---|---|
| `scenarios/catalog-library/01-search-and-core-reads.txt` | `search` (multi-type + null-slot removal), `track`, `track-find`, `album`, `album-tracks`, `artist`, and `artist-albums` (`--include-groups`), search-then-act `searched`, strict validation, error mapping, and JSON/`--text` parity [CL-1, CL-2, CL-3, CL-4, CL-12] |
| `scenarios/catalog-library/02-shows-episodes-and-audiobooks.txt` | `search --type audiobook`, `show`, `show-episodes`, `episode`, `audiobook`, and `audiobook-chapters`, search-then-act, pagination, empty/malformed/404 handling, and JSON/`--text` parity [CL-1, CL-5, CL-6, CL-7, CL-12] |
| `scenarios/catalog-library/03-library-and-follow-management.txt` | `track\|album\|show\|episode\|audiobook-saved\|save\|remove` and `artist-following\|follow\|unfollow` across `--uris-file`/stdin `-`, deduplication, 40-URI `/me/library` chunking, cursor pagination, best-effort enrichment, and fail-fast validation [CL-8, CL-9, CL-12] |
| `scenarios/catalog-library/04-user-and-deprecated.txt` | `user-me`, `user-top` (with shorthand `--time-range` normalization), `track-features`, and `track-recommendations` (`403`/`404` → `DEPRECATED`), empty/malformed/timeout handling, and JSON/`--text` parity [CL-10, CL-11, CL-12] |

```bash
bun run harness run scenarios/catalog-library
```

## By hand

### 1. Real Spotify Web API catalog & library smoke checks (after Slice 05 CLI wiring)

1. Run `spotify search "daft punk" --type track,album,artist --limit 5` and `--text` against an authenticated account.
   - Verify results are normalized cleanly with no `null` crashes and matching JSON/`--text` fields. [CL-1]
2. Run `spotify artist "Daft Punk" --text` and `spotify artist albums "Daft Punk" --include-groups album --limit 5 --text`.
   - Verify search-then-act resolution and album list pagination. [CL-4]
3. Run `spotify show <id_or_query> --text`, `spotify show episodes <id_or_query> --limit 5 --text`, `spotify episode <id_or_query> --text`, and `spotify audiobook <id_or_query> --text`.
   - Verify show, episode, and audiobook metadata (noting audiobooks require a supported market account). [CL-5, CL-6, CL-7]
4. Save and remove a test track via `spotify track save <uri> --text` and `spotify track remove <uri> --text`, and check `spotify user me --text` and `spotify top tracks --time-range short --limit 5 --text`.
   - Verify `/me/library` mutations enrich output cleanly and `short` normalizes to `short_term`. [CL-8, CL-9, CL-10]
5. Run `spotify track features <id>` on a dev-mode app.
   - Verify HTTP `403` maps cleanly to `ErrorCode.DEPRECATED` (exit code `3`). [CL-11]
