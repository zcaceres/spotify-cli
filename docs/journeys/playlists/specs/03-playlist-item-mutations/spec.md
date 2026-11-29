# Slice 03: Playlist Item Mutations (`add`, `remove`, `replace`)

Part of the [Playlists plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [Slice 02](../02-playlist-create-and-update/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) PL-6, PL-7, PL-8, and PL-9.

## Goal

Add pure batch-input parsing, track + episode item validation, 100-URI chunking, `--match` and raw 1-based `--index`
removal selection, Spotify API ports/mock handlers, formatters, and harness commands for `playlist-add`,
`playlist-replace`, and `playlist-remove`. Prove `--uris-file` & stdin `-` concatenation (with blank/`#` stripping and
`INVALID_ARGUMENT` on unreadable files or empty effective lists), track + episode parity (`--type track|episode`),
advancing `--position` across 100-URI `add` chunks, `PUT` + sequential `POST` 100-URI `replace` chunking and `--clear`,
`--match` (0-match → `NOT_FOUND`) and raw 1-based `--index` (unavailable/local → `INVALID_ARGUMENT`) with deduplicated
100-URI `DELETE` chunks, best-effort metadata enrichment (`snapshot_id` + `items` + `searched`), and full JSON/`--text`
parity.

**Done when:** the tests below pass, and `scenarios/playlists/03-playlist-item-mutations.txt` replays cleanly
(`bun run harness run scenarios/playlists/03-playlist-item-mutations.txt`).

## Scope

**In:**
- `src/playlists/nouns.ts`: `PLAYLIST_MAX_URIS_PER_REQUEST`, `PlaylistItemType`, `ValidatedPlaylistItemInput`,
  `ResolvedPlaylistItem`, `PlaylistMutationResult`.
- `src/playlists/ports.ts`: `AddPlaylistItems`, `ReplacePlaylistItems`, `RemovePlaylistItems`, `ReadBatchFile`,
  `ReadBatchStdin`, `SearchTopPlaylistItem`, `LookupPlaylistItemSummary`.
- `src/playlists/verbs.ts`: `parseBatchLines`, `validatePlaylistItemType`, `validateInsertPosition`,
  `validatePlaylistItemInputs`, `chunkPlaylistUris`, `parseRemoveIndices`, `selectItemsToRemove`,
  `dedupeResolvedPlaylistItems`.
- `src/playlists/format.ts`: `formatPlaylistMutation`.
- `src/integrations/spotify-api/mock.ts`: `addPlaylistItems` (`POST /playlists/{id}/items`), `replacePlaylistItems`
  (`PUT /playlists/{id}/items`), `removePlaylistItems` (`DELETE /playlists/{id}/items`), and query log
  (`queries()`, `clearQueries()`).
- `src/integrations/local-store/mock.ts` & `cli/commands/store.ts`: in-memory batch file helpers (`store write-file`,
  `store write-bulk-uris`, `store remove-file`).
- `src/integrations/terminal/mock.ts` & `cli/commands/terminal.ts`: multi-line stdin helper (`terminal stdin`).
- Harness domain commands (`cli/commands/playlists.ts`, `cli/commands/index.ts`): `playlist-add`, `playlist-replace`,
  `playlist-remove`.
- Harness world subcommands (`cli/commands/spotify.ts`): `spotify queries`, `spotify clear-queries`.

**Out:**
- Production CLI wiring (`src/integrations/spotify-api/real-playlists.ts`, `src/commands/playlists.ts`,
  `src/commands/index.ts`, `src/formatters.ts`, `src/parse.ts`, `docs/commands.md`) (Slice 04).

## Vocabulary

The Terminology this slice uses.

- **Playlist**, **Playlist Item**, **Track**, **Episode**, **Entity Reference**, **Resolved Match**, **Item Summary**,
  **add playlist items**, **remove playlist items**, **replace playlist items**

## What it reads and writes

| Payload | Shape |
|---|---|
| `PLAYLIST_MAX_URIS_PER_REQUEST` | `100` (I5) |
| `PlaylistItemType` | `"track" \| "episode"` (D33) |
| `ValidatedPlaylistItemInput` | `{ readonly kind: "uri"; readonly type: PlaylistItemType; readonly id: string; readonly uri: string } \| { readonly kind: "query"; readonly type: PlaylistItemType; readonly query: string }` |
| `ResolvedPlaylistItem` | `{ readonly type: PlaylistItemType; readonly id: string; readonly uri: string; readonly summary?: ItemSummary }` |
| `PlaylistMutationResult` | `{ readonly status: "added" \| "replaced" \| "removed"; readonly snapshot_id: string; readonly uris: readonly string[]; readonly items?: readonly ItemSummary[]; readonly searched?: readonly ResolvedMatch[] } \| { readonly status: "cleared"; readonly snapshot_id: string }` |

## Verbs (`src/playlists/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `parseBatchLines(content)` | Splits on `/\r?\n/`, trims lines, drops blank lines and `#` comments (D10, D38). | *(pure list)* |
| `validatePlaylistItemType(raw)` | Defaults omitted `--type` to `"track"`; accepts `"track"` or `"episode"` (D33). | `INVALID_ARGUMENT`: `Invalid --type for playlist items: <raw>. Must be track or episode` |
| `validateInsertPosition(raw)` | Optional strict base-10 integer `>= 0` (D13, D36, I7). | `INVALID_ARGUMENT`: `--position must be a non-negative integer` |
| `validatePlaylistItemInputs(rawItems, defaultType)` | Parses each input with `parseEntityReference`; allows `track`/`episode` URIs/URLs, maps bare 22-char IDs and queries using `defaultType`; rejects container URIs (D7, D33, I3). | `INVALID_ARGUMENT`: `Malformed Spotify URI: ...` / `Malformed Spotify URL: ...` / `Playlist items only support track and episode URIs, got <type>` |
| `chunkPlaylistUris(uris, maxSize)` | Partitions `uris` into ordered chunks of at most `maxSize` (`100`, D9, D35, D36, I5). | *(pure chunks)* |
| `parseRemoveIndices(rawValues)` | Splits comma-separated repeatable `--index` values, validating strict base-10 integers `>= 1` (D13, D36, I7). | `INVALID_ARGUMENT`: `Invalid --index value: "<raw>" (must be a positive 1-based integer)` |
| `selectItemsToRemove(allItems, matchValues, indices)` | Rejects empty or whitespace-only `--match` values (D13, I7). Matches `--match` case-insensitively across track name/artists and episode name/show (skipping unavailable/local slots); fails with `NOT_FOUND` on 0-match filter (D36). Resolves raw 1-based `--index` slots; fails with `INVALID_ARGUMENT` if out-of-range, unavailable, or local (D32, D36). | `NOT_FOUND`: `No items matching "<match>" found in playlist` · `INVALID_ARGUMENT`: `--match cannot be empty` / `Invalid index <n>: playlist has <total> items (1-based)` / `Cannot remove slot <n>: item is unavailable and has no Spotify URI` / `Cannot remove slot <n>: local tracks cannot be removed by Spotify URI` |
| `dedupeResolvedPlaylistItems(items)` | Deduplicates resolved items by `uri`, preserving first-seen order (D36). | *(pure list)* |

## Queries (`src/playlists/queries.ts`)

No derived queries in Slice 03.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `playlist-add <id\|uri\|url> [<uri>...] [--uris-file <path>] [-] [--type track\|episode] [--position <n>] [--text[=true\|false]]` | domain | Validates target (`write`), position, type, and concatenated batch inputs; resolves items; sends sequential 100-URI `POST /playlists/{id}/items` chunks advancing `position += chunk.length`; performs best-effort enrichment and formats result. |
| `playlist-replace <id\|uri\|url> ([<uri>...] [--uris-file <path>] [-] [--type track\|episode] \| --clear) [--text[=true\|false]]` | domain | Validates target (`write`) and `--clear` exclusivity; for `--clear` sends `PUT { uris: [] }`; otherwise resolves items and sends `PUT` (first 100) + sequential `POST` chunks (100 each) with best-effort enrichment. |
| `playlist-remove <id\|uri\|url> [<uri>...] [--uris-file <path>] [-] [--type track\|episode] [--match <text>] [--index <n[,m]>] [--text[=true\|false]]` | domain | Validates target (`write`) and selectors; resolves direct items, fetches all raw playlist items when `--match`/`--index` are used, deduplicates URIs, sends sequential 100-URI `DELETE /playlists/{id}/items` chunks (`{ items: [{ uri }] }`) with best-effort enrichment. |
| `store write-file <path> <content...>` | world | Writes an in-memory UTF-8 file (`\n` decoded to newlines) for `--uris-file` testing. |
| `store write-bulk-uris <path> <count>` | world | Writes `<count>` synthetic track URIs into an in-memory file for 100-URI chunking tests. |
| `store remove-file <path>` | world | Deletes an in-memory file to test missing `--uris-file` error handling. |
| `terminal stdin <content...>` | world | Queues multi-line stdin content (`\n` decoded to newlines) for `-` batch input. |
| `spotify queries` / `spotify clear-queries` | world | Prints or clears the recorded outbound Spotify API mutation call log. |

## Placeholders

None — all playlist item mutation rules are decided (`D1`, `D3`, `D7`, `D9`, `D10`, `D12`, `D13`, `D32`–`D36`, `D38`).

## Tests

- **Example tests** (`src/playlists/playlists.test.ts`): pure given/when/then tests for `parseBatchLines`, `validatePlaylistItemType`, `validateInsertPosition`, `validatePlaylistItemInputs`, `chunkPlaylistUris`, `parseRemoveIndices`, `selectItemsToRemove` (track/episode `--match`, 0-match `NOT_FOUND`, raw 1-based `--index`, unavailable/local/out-of-range rejection), `dedupeResolvedPlaylistItems`, and `formatPlaylistMutation`.
- **Scenario:** `scenarios/playlists/03-playlist-item-mutations.txt`.
