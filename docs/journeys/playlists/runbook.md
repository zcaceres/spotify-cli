# Runbook: Playlists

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
| `scenarios/playlists/01-playlist-inspect.txt` | `playlist`, `playlist-list`, and `playlist-items` across URI/legacy URI/share URL/bare ID/search-then-act, `additional_types=track,episode`, raw 1-based slots (track, episode, unavailable, local), empty lists, strict pagination bounds, malformed payload rejection, and JSON/`--text` parity [PL-1, PL-2, PL-3, PL-10] |
| `scenarios/playlists/02-playlist-create-and-update.txt` | `playlist-create` and `playlist-update` across `--name`, `--description` (including `""`), `--public\|--private`, `--collaborative\|--no-collaborative`, explicit write-target rejection of queries, conflict validation, and JSON/`--text` parity [PL-4, PL-5, PL-9, PL-10] |
| `scenarios/playlists/03-playlist-item-mutations.txt` | `playlist-add`, `playlist-replace`, and `playlist-remove` across `--uris-file`/stdin `-`, track & episode resolution, 100-URI chunking (`add` advancing `--position`, `replace` `PUT`+`POST` & `--clear`, `remove` `--match`/raw 1-based `--index` & `DELETE` chunks), best-effort enrichment, and fail-fast validation [PL-6, PL-7, PL-8, PL-9] |

```bash
bun run harness run scenarios/playlists
```

## By hand

### 1. Real Spotify Feb 2026 `/items` contract checks (after Slice 04 CLI wiring)

1. Run `spotify playlist list --limit 5` and `spotify playlist list --limit 5 --text` against an authenticated account.
   - Verify playlist IDs, owners, item counts, public/collaborative flags, and `snapshot_id` match your Spotify library. [PL-2]
2. Pick a playlist containing at least one podcast episode or unavailable/local item and run:
   - `spotify playlist <id_or_url>` and `spotify playlist <id_or_url> --text`
   - `spotify playlist items <id_or_url> --limit 10` and `spotify playlist items <id_or_url> --limit 10 --text`
   - Verify raw 1-based slot numbers, episode titles/shows, unavailable slot rendering, and `added_at` timestamps. [PL-1, PL-3]
3. Create a private test playlist (`spotify playlist create "CLI Smoke Test" --private`), update its description (`spotify playlist update <id> --description "Smoke"`), add >100 items via `--uris-file` (or a mix of tracks & episodes), remove one by `--index` and one by `--match`, and clear it via `spotify playlist replace <id> --clear`.
   - Verify every mutation succeeds with a valid `snapshot_id` and enriched items. [PL-4, PL-5, PL-6, PL-7, PL-8]
