# Slice 02: Playlist Create & Update

Part of the [Playlists plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [Slice 01](../01-playlist-inspect/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) PL-4, PL-5, and PL-9 (create/update errors).

## Goal

Add pure validation, Spotify API ports, mock handlers, formatters, and harness commands for `playlist-create` and
`playlist-update` (with `playlist rename` omitted per D4). Prove strict client-side validation of playlist names,
explicit write-target playlist references (D34), mutually exclusive visibility/collaborative flags (`--public`/`--private`,
`--collaborative`/`--no-collaborative`, and `--public` + `--collaborative` rejection, D37), empty-update rejection,
description clearing (`--description ""`), outbound body tracking via `spotify last-query`, malformed created-playlist
edge rejection, and full JSON/`--text` parity.

**Done when:** the tests below pass, and `scenarios/playlists/02-playlist-create-and-update.txt` replays cleanly
(`bun run harness run scenarios/playlists/02-playlist-create-and-update.txt`).

## Scope

**In:**
- `src/playlists/nouns.ts`: `CreatePlaylistInput`, `CreatePlaylistRequest`, `UpdatePlaylistInput`,
  `UpdatePlaylistRequest`, `PlaylistUpdateResult`.
- `src/playlists/ports.ts`: `CreatePlaylist`, `UpdatePlaylist`.
- `src/playlists/verbs.ts`: `validateCreatePlaylist`, `validateUpdatePlaylist`.
- `src/playlists/format.ts`: `formatPlaylistCreated`, `formatPlaylistUpdated`.
- `src/integrations/spotify-api/mock.ts`: `createPlaylist` (`POST /me/playlists`) and `updatePlaylist`
  (`PUT /playlists/{id}`), recording exact `METHOD <path> <json-body>` in `lastQuery()`.
- Harness domain commands (`cli/commands/playlists.ts`, `cli/commands/index.ts`): `playlist-create`, `playlist-update`.

**Out:**
- `playlist add`, `playlist remove`, `playlist replace`, `--uris-file`, stdin `-`, and 100-URI chunking (Slice 03).
- Production CLI wiring (`src/commands/playlists.ts`, `src/commands/index.ts`, dropping legacy `playlist rename`) (Slice 04).

## Vocabulary

The Terminology this slice uses.

- **Playlist**, **Entity Reference**, **create playlist**, **update playlist**

## What it reads and writes

| Payload | Shape |
|---|---|
| `CreatePlaylistRequest` | `{ readonly name: string; readonly description?: string; readonly public?: boolean; readonly collaborative?: boolean }` |
| `UpdatePlaylistRequest` | `{ readonly id: string; readonly name?: string; readonly description?: string; readonly public?: boolean; readonly collaborative?: boolean }` |
| `PlaylistUpdateResult` | `{ readonly id: string; readonly name?: string; readonly description?: string; readonly public?: boolean; readonly collaborative?: boolean }` |

## Verbs (`src/playlists/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validateCreatePlaylist(input)` | Requires non-empty trimmed `name`; rejects `--public` + `--private` and `--public` + `--collaborative`; sets `public: false` automatically when `--collaborative` is enabled without explicit `--private`; omits empty `--description` (D13, D37, I7). | `INVALID_ARGUMENT`: `Usage: spotify playlist create <name> [--description <text>] [--public\|--private] [--collaborative]` / `Cannot specify both --public and --private` / `Cannot specify both --public and --collaborative (Spotify requires collaborative playlists to be private)` |
| `validateUpdatePlaylist(input)` | Validates target via `validatePlaylistTarget(..., "write")` (rejecting raw queries and non-playlist URIs, D34); rejects `--public` + `--private`, `--collaborative` + `--no-collaborative`, `--public` + `--collaborative`, empty `--name`, and empty update with zero fields; allows `--description ""` to clear description (D4, D13, D34, D37, I3, I7). | `INVALID_ARGUMENT`: `Usage: spotify playlist update <id\|uri\|url> [--name <text>] [--description <text>] [--public\|--private] [--collaborative\|--no-collaborative]` / `Playlist mutations require a playlist URI, URL, or 22-character ID (got query: "<query>")` / `Cannot specify both --public and --private` / `Cannot specify both --collaborative and --no-collaborative` / `Cannot specify both --public and --collaborative (Spotify requires collaborative playlists to be private)` / `Playlist --name cannot be empty` / `At least one field must be provided: --name, --description, --public/--private, or --collaborative/--no-collaborative` |

## Queries (`src/playlists/queries.ts`)

No derived queries in Slice 02.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `playlist-create <name> [--description <text>] [--public\|--private] [--collaborative] [--text[=true\|false]]` | domain | Validates via `validateCreatePlaylist`, calls `CreatePlaylist` (`POST /me/playlists`), parses response via `parsePlaylist`, prints via `formatPlaylistCreated`. |
| `playlist-update <id\|uri\|url> [--name <text>] [--description <text>] [--public\|--private] [--collaborative\|--no-collaborative] [--text[=true\|false]]` | domain | Validates via `validateUpdatePlaylist`, calls `UpdatePlaylist` (`PUT /playlists/{id}`), prints via `formatPlaylistUpdated`. |

## Placeholders

None — all create and update rules are decided (`D1`, `D4`, `D13`, `D34`, `D37`).

## Tests

- **Example tests** (`src/playlists/playlists.test.ts`): pure given/when/then unit tests for `validateCreatePlaylist`, `validateUpdatePlaylist`, `formatPlaylistCreated`, and `formatPlaylistUpdated`.
- **Scenario:** `scenarios/playlists/02-playlist-create-and-update.txt`.
