# Playlists: Plan

How the journey is built, slice by slice. What it must do is in its [acceptance criteria](acceptance-criteria.md);
decisions (D#) and questions (U#) are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md).

## Sources

The designs, flows, tickets and documents behind this journey, from its design session.

- [REQUIREMENTS.md](../../../REQUIREMENTS.md): D1–D7, D9–D10, D12–D13, D32–D38, and I1–I3, I5, I7–I8.
- Legacy playlists implementation: `src/commands/playlists.ts`, `src/api/playlists.ts`, `src/schemas/playlist.ts`, `src/parse.ts`, `src/formatters.ts`, `src/commands/index.ts`, `docs/commands.md`, `fixtures/{playlist,playlist-tracks}.json`.
- [Spotify Web API Playlists Reference](https://developer.spotify.com/documentation/web-api/reference/get-playlist): Feb 2026 `/playlists/{id}/items` (`GET`, `POST`, `PUT`, `DELETE` with `{ items: [{ uri }] }`), `/me/playlists`, `/playlists/{id}`, `additional_types=track,episode`, and 100-URI per-request limits.

## Shape

A Human Listener or Agent / Script with an active Auth Session inspects playlists (`playlist`), lists their own
playlists (`playlist list`), and lists playlist items (`playlist items`) across tracks, podcast episodes, local tracks,
and `null`/unavailable slots with raw 1-based slot numbering and full JSON/`--text` parity. The actor creates and
updates playlists (`playlist create`, `playlist update`, with `playlist rename` dropped), and curates playlist items
(`playlist add`, `playlist replace`, `playlist remove`) from positional inputs, `--uris-file`, and stdin `-`, with
track + episode parity, safe target resolution, 100-URI chunking, and consistent best-effort enrichment.

## Contexts, verbs and queries

Where this journey lives in the code. Each noun is a type in the context's `nouns.ts`. Each verb is a function in its
`verbs.ts`, and each derived noun a function in its `queries.ts`, each with a harness command of the same name.

| Context | Nouns | Verbs | Queries | Harness commands |
|---|---|---|---|---|
| `src/playlists/` | `Playlist`, `PlaylistSummary`, `PlaylistItem`, `PlaylistItemEntry`, `PlaylistListPage`, `PlaylistItemsPage`, `PlaylistTarget`, `PlaylistPagination`, `PlaylistError`, `CreatePlaylistRequest`, `UpdatePlaylistRequest`, `PlaylistUpdateResult`, `PlaylistItemType`, `ValidatedPlaylistItemInput`, `ResolvedPlaylistItem`, `PlaylistSnapshotResponse`, `PlaylistMutationResult` | `validatePlaylistTarget`, `validatePlaylistPagination`, `parsePlaylist`, `parsePlaylistList`, `parsePlaylistItems`, `validateCreatePlaylist`, `validateUpdatePlaylist`, `parseBatchLines`, `validatePlaylistItemType`, `validateInsertPosition`, `validatePlaylistItemInputs`, `chunkPlaylistUris`, `parseRemoveIndices`, `selectItemsToRemove`, `dedupeResolvedPlaylistItems` | *(none)* | `playlist`, `playlist-list`, `playlist-items`, `playlist-create`, `playlist-update`, `playlist-add`, `playlist-remove`, `playlist-replace` |
| `src/shared/` | `EntityType`, `EntityReference`, `ItemSummary`, `ResolvedMatch` | `parseEntityReference` | — | *(reused across target and item parsing)* |

## External systems

Every system outside ours is mocked in `src/integrations/<system>/`; world commands make it do what the journey needs.

| System | What we need from it | World commands |
|---|---|---|
| `spotify-api` | Playlist endpoints (`GET /playlists/{id}`, `GET /me/playlists`, `GET/POST/PUT/DELETE /playlists/{id}/items`, `POST /me/playlists`, `PUT /playlists/{id}`), catalog search (`type=playlist|track|episode`) & item lookup, `additional_types=track,episode` query tracking, `404`/`403`/malformed payloads | `spotify playlist <default\|mixed\|empty\|malformed>`, `spotify playlists <default\|empty\|malformed>`, `spotify search-empty`, `spotify lookup-fail`, `spotify next-status <status>`, `spotify last-query`, `spotify queries`, `spotify clear-queries`, `spotify calls` |
| `local-store` | Reading `--uris-file <path>` (including missing/unreadable errors) | `store write-file <path> <content...>`, `store write-bulk-uris <path> <count>`, `store remove-file <path>` |
| `terminal` | Reading piped stdin `-` | `terminal stdin <content...>` |

## Slices

Each slice is one capability, wired through every part of the system (harness commands, verbs, ports, mocks) with
a scenario that runs it. The first is the **tracer bullet**: the narrowest path a user would recognize, and nothing
else. Each later slice adds one capability, chosen from the criteria not yet met or from what running the journey
turned up. Each has a [spec](specs/) and a scenario in `scenarios/playlists/`.

### Done

1. **01: Playlist Inspect** *(tracer bullet)* — Inspect `playlist`, `playlist list`, and `playlist items` with `additional_types=track,episode`, read target resolution (URI, legacy user URI, share URL, bare ID, search-then-act), raw 1-based slots across tracks/episodes/local/unavailable entries, strict pagination validation, malformed payload edge errors, and JSON/`--text` parity. Covers PL-1, PL-2, PL-3, PL-10. ([spec](specs/01-playlist-inspect/spec.md), `scenarios/playlists/01-playlist-inspect.txt`)
2. **02: Playlist Create & Update** — `playlist create` (`--description`, `--public|--private`, `--collaborative`) and `playlist update` (explicit playlist target, `--name`, `--description`, `--public|--private`, `--collaborative|--no-collaborative`, rejecting empty updates & `--public` + `--collaborative`). Covers PL-4, PL-5, PL-9 (create/update errors). ([spec](specs/02-playlist-create-and-update/spec.md), `scenarios/playlists/02-playlist-create-and-update.txt`)
3. **03: Playlist Item Mutations (`add`, `remove`, `replace`)** — `--uris-file` & stdin `-`, track + episode resolution (`--type track|episode`), 100-URI chunking (`add` with advancing `--position`, `replace` via `PUT`+`POST` & `--clear`, `remove` with `--match` & raw 1-based `--index` + deduplicated `DELETE` chunks), and best-effort enrichment (`snapshot_id` + `items` + `searched`). Covers PL-6, PL-7, PL-8, PL-9. ([spec](specs/03-playlist-item-mutations/spec.md), `scenarios/playlists/03-playlist-item-mutations.txt`)
4. **04: Production CLI Wiring** — Wire `src/integrations/spotify-api/real-playlists.ts`, `src/commands/playlists.ts`, `src/commands/index.ts` (rename `playlist tracks` → `playlist items`, add `playlist replace`, drop `playlist rename`), `src/formatters.ts`, `src/parse.ts` (unreadable `--uris-file` → `argsError`), tests, and `docs/commands.md`. Covers PL-1 through PL-10, D4, D6. ([spec](specs/04-cli-wiring/spec.md))

### Next

*(All planned Playlists slices are complete.)*

## Deferred

- `--all` automatic multi-page pagination (`Not Yet in Scope`, D13).
- `--market <iso>` override flag on playlist reads (`Not Yet in Scope`, D13).
- `--dry-run` preview mode for mutating playlist commands (`Not Yet in Scope`, D13).
- Playlist cover image upload/management or collaborative folder organization (`Not Yet in Scope`).
- `--snapshot-id` optimistic concurrency flag on `playlist remove`.
- Persistent disk Metadata Cache (`~/.spotify-cli/cache.json`) — owned by and shipped in the `cache` journey (D8, D47, I4).
- Non-playlist `show` / `episode` / `audiobook` catalog commands — owned by and shipped in the `catalog-library` journey (D40).
