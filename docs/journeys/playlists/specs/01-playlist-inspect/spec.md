# Slice 01: Playlist Inspect

Part of the [Playlists plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Tracer bullet for the Playlists journey.

Covers [acceptance criteria](../../acceptance-criteria.md) PL-1, PL-2, PL-3, and PL-10.

## Goal

Establish the `src/playlists/` bounded context and harness commands for inspecting playlists and their items:
`playlist`, `playlist-list`, and `playlist-items`. Prove read target resolution (canonical URI, legacy
`spotify:user:<user>:playlist:<id>` URI, `open.spotify.com` share URL, 22-char bare ID, and search-then-act with
`searched` / `NOT_FOUND`), `additional_types=track,episode` query tracking, raw 1-based slot numbering across tracks,
episodes, unavailable (`null`) slots, and local tracks, strict client-side pagination validation, clean Zod edge
rejection of malformed Spotify payloads, and full JSON/`--text` parity.

**Done when:** the tests below pass, and `scenarios/playlists/01-playlist-inspect.txt` replays cleanly
(`bun run harness run scenarios/playlists/01-playlist-inspect.txt`).

## Scope

**In:**
- `src/playlists/` bounded context (`nouns.ts`, `verbs.ts`, `ports.ts`, `format.ts`, `playlists.test.ts`).
- `src/integrations/spotify-api/mock.ts`: add playlist inspect fixtures & handlers (`GET /playlists/{id}`,
  `GET /me/playlists`, `GET /playlists/{id}/items`, `GET /search?type=playlist`), scriptable playlist fixture setters,
  and `lastQuery()` tracking.
- Harness domain commands (`cli/commands/playlists.ts`, `cli/commands/index.ts`): `playlist`, `playlist-list`,
  `playlist-items`.
- Harness world commands (`cli/commands/spotify.ts`): `spotify playlist <default|mixed|empty|malformed>`,
  `spotify playlists <default|empty|malformed>`.

**Out:**
- `playlist create` and `playlist update` (Slice 02).
- `playlist add`, `playlist remove`, `playlist replace`, `--uris-file` / stdin `-`, and 100-URI chunking (Slice 03).
- Production CLI wiring into `src/commands/playlists.ts`, `src/commands/index.ts`, `src/formatters.ts`, `src/parse.ts`,
  and `docs/commands.md` (Slice 04).

## Vocabulary

The Terminology this slice uses.

- **Playlist**, **Playlist Summary**, **Playlist Item**, **Playlist Item Entry**, **Track**, **Episode**, **Entity Reference**, **Resolved Match**, **Item Summary**,
  **get playlist**, **list playlists**, **list playlist items**

## What it reads and writes

| Payload | Shape |
|---|---|
| `PlaylistTarget` | `{ readonly kind: "id"; readonly id: string } \| { readonly kind: "query"; readonly query: string }` |
| `PlaylistPagination` | `{ readonly limit?: number; readonly offset?: number }` |
| `PlaylistSummary` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly description: string; readonly owner: string; readonly public: boolean \| null; readonly collaborative: boolean; readonly total: number; readonly snapshot_id: string }` |
| `Playlist` | `PlaylistSummary & { readonly followers: number; readonly searched?: readonly ResolvedMatch[] }` |
| `PlaylistItemEntry` | `{ readonly kind: "track"; readonly id: string; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly album: string; readonly duration_ms: number } \| { readonly kind: "episode"; readonly id: string; readonly uri: string; readonly name: string; readonly show: string; readonly duration_ms: number } \| { readonly kind: "local"; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly album: string; readonly duration_ms: number } \| { readonly kind: "unavailable" }` |
| `PlaylistItem` | `{ readonly position: number; readonly added_at: string \| null; readonly added_by: string \| null; readonly is_local: boolean; readonly entry: PlaylistItemEntry }` |
| `PlaylistListPage` | `{ readonly items: readonly PlaylistSummary[]; readonly total: number; readonly limit: number; readonly offset: number }` |
| `PlaylistItemsPage` | `{ readonly items: readonly PlaylistItem[]; readonly total: number; readonly limit: number; readonly offset: number; readonly searched?: readonly ResolvedMatch[] }` |
| `PlaylistError` | `{ readonly exitCode: 1 \| 3 \| 4; readonly code: "INVALID_ARGUMENT" \| "NOT_FOUND" \| "FORBIDDEN" \| "RATE_LIMITED" \| "API_ERROR" \| "NETWORK_ERROR"; readonly message: string }` |

## Verbs (`src/playlists/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validatePlaylistTarget(raw, mode)` | Parses `raw` via `parseEntityReference` (D7, D34, I3). Accepts playlist URI (including legacy `spotify:user:<user>:playlist:<id>`), share URL, or 22-char bare ID; rejects non-playlist URIs. In `"read"` mode accepts search queries; in `"write"` mode rejects search queries. | `INVALID_ARGUMENT`: `Usage: spotify playlist <id\|uri\|url\|query>` / `Usage: spotify playlist <id\|uri\|url>` / `Malformed Spotify URI: <raw>` / `Malformed Spotify URL: <raw>` / `Expected a playlist URI, got <type>` / `Playlist mutations require a playlist URI, URL, or 22-character ID (got query: "<query>")` |
| `validatePlaylistPagination(input, maxLimit)` | Parses optional `limit` and `offset` as strict base-10 integers (`/^-?\d+$/`); requires `1 <= limit <= maxLimit` (`50` for `playlist list`, `100` for `playlist items`) and `offset >= 0` (D13, D38, I7). | `INVALID_ARGUMENT`: `--limit must be an integer between 1 and <maxLimit>` / `--offset must be a non-negative integer` |
| `parsePlaylist(raw, searched?)` | Validates Feb 2026 `GET /playlists/{id}` JSON with Zod into `Playlist` (reading `items.total`, falling back to `tracks.total` if absent), attaching optional `searched` (D5, D33, I2). | `API_ERROR`: `Invalid playlist response from Spotify` |
| `parsePlaylistList(raw)` | Validates `GET /me/playlists` JSON with Zod into `PlaylistListPage` (D5, I2). | `API_ERROR`: `Invalid playlist list response from Spotify` |
| `parsePlaylistItems(raw, searched?)` | Validates Feb 2026 `GET /playlists/{id}/items` JSON with Zod into `PlaylistItemsPage`, assigning raw 1-based `position = offset + i + 1` to every slot and modeling `track`, `episode`, `local`, and `unavailable` (`item: null`) entries without crashing (D2, D5, D32, D33, I2). | `API_ERROR`: `Invalid playlist items response from Spotify` |

## Queries (`src/playlists/queries.ts`)

No derived queries in Slice 01 (all inspection functions validate external input or external Spotify JSON and may be
refused with `Result`, so they live in `src/playlists/verbs.ts`).

## Harness

| Command | Kind | What it does |
|---|---|---|
| `playlist <target> [--text[=true\|false]]` | domain | Resolves `<target>` via `validatePlaylistTarget(raw, "read")` (and `searchTopPlaylist` when query), fetches `GET /playlists/{id}?additional_types=track,episode`, validates via `parsePlaylist`, and prints JSON or `--text`. |
| `playlist-list [--limit <n>] [--offset <n>] [--text[=true\|false]]` | domain | Validates flags via `validatePlaylistPagination(..., 50)`, fetches `GET /me/playlists`, validates via `parsePlaylistList`, and prints JSON or `--text`. |
| `playlist-items <target> [--limit <n>] [--offset <n>] [--text[=true\|false]]` | domain | Resolves `<target>` via `validatePlaylistTarget(raw, "read")`, validates pagination via `validatePlaylistPagination(..., 100)`, fetches `GET /playlists/{id}/items?additional_types=track,episode`, validates via `parsePlaylistItems`, and prints JSON or `--text`. |
| `spotify playlist <default\|mixed\|empty\|malformed>` | world | Sets the mocked Spotify playlist and playlist-items fixture (`mixed` contains track, episode, `null`/unavailable slot, and local track). |
| `spotify playlists <default\|empty\|malformed>` | world | Sets the mocked Spotify user playlists list fixture. |

## Placeholders

None — all Playlist inspect rules are decided (`D1`, `D2`, `D5`, `D6`, `D7`, `D10`, `D13`, `D32`, `D33`, `D34`, `D38`, `D39`).

## Tests

- **Example tests** (`src/playlists/playlists.test.ts`): pure given/when/then unit tests for `validatePlaylistTarget` (URI, legacy user URI, share URL, bare ID, non-playlist URI rejection, read vs. write query handling), `validatePlaylistPagination` (`1..50` vs. `1..100`, negative/float/trailing-garbage rejection), `parsePlaylist`, `parsePlaylistList`, `parsePlaylistItems` (tracks, episodes, local tracks, `null`/unavailable slots, offset-adjusted raw 1-based positions, malformed payloads), and JSON/`--text` parity in `format.ts`.
- **Scenario:** `scenarios/playlists/01-playlist-inspect.txt`.
