# Slice 04: Production CLI Wiring

Part of the [Playlists plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [Slice 01](../01-playlist-inspect/spec.md),
[Slice 02](../02-playlist-create-and-update/spec.md), and [Slice 03](../03-playlist-item-mutations/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) PL-1 through PL-10 (plus D4, D6, D13, D14).

## Goal

Wire the production `spotify` CLI (`src/commands/playlists.ts`, `src/commands/index.ts`, `src/formatters.ts`,
`src/cli.ts`, `src/parse.ts`, and `src/integrations/spotify-api/real-playlists.ts`) onto the `src/playlists/` bounded
context. Rename `playlist tracks` to `playlist items` (`D6`), wire up `playlist replace` (`D3`, `D35`), remove
redundant `playlist rename` (`D4`, `D37`), wrap unreadable `--uris-file` errors as `INVALID_ARGUMENT` (`D13`, `D38`),
register `--clear` as a boolean flag (`D13`, `I7`), and align `docs/commands.md` with the v1.0 Playlists command
surface (`D14`).

**Done when:** `bun run lint`, `bun run typecheck`, `bun test`, and `bun run harness run scenarios` all pass, and the
production CLI unit tests prove every Playlists criterion (`PL-1`–`PL-10`) through the real adapter and command
handlers.

## Scope

**In:**
- `src/integrations/spotify-api/real-playlists.ts` + `real-playlists.test.ts`: real Spotify Web API adapter
  implementing `src/playlists/ports.ts` over `FetchFn` (always sending `additional_types=track,episode` on
  `GET /playlists/{id}` and `GET /playlists/{id}/items`, handling `SimplifiedEpisodeObject` without `show` on
  `/search?type=episode`, and mapping `404`/`403`/network errors cleanly).
- `src/commands/playlists.ts` + `playlists.test.ts`: `createPlaylistCommands` and exported handlers (`playlistCommand`,
  `playlistsCommand`, `playlistItemsCommand`, `playlistAddCommand`, `playlistReplaceCommand`, `playlistRemoveCommand`,
  `playlistCreateCommand`, `playlistUpdateCommand`), delegating all domain rules to `src/playlists/verbs.ts`.
- `src/commands/index.ts`: register `playlist items` (renaming `playlist tracks`), register `playlist replace`, and
  remove `playlist rename` (`D4`, `D6`).
- `src/cli.ts` + `src/cli.test.ts`: add `"clear"` to `BOOLEAN_FLAGS` (`D13`, `I7`) and update subcommand tests.
- `src/parse.ts` + `src/test/parse.test.ts`: wrap unreadable/missing `--uris-file` errors in
  `argsError(..., ErrorCode.INVALID_ARGUMENT)` (`ExitCode.ARGS`, 1, `D13`, `D38`).
- `src/formatters.ts` + `src/formatters.test.ts`: delegate normalized playlist payloads to `src/playlists/format.ts`
  via strict Zod checks with safe raw Spotify fallbacks (`D1`, `D5`, `I1`, `I2`).
- `docs/commands.md`: update Playlists section (`playlist items`, `playlist replace`, remove `playlist rename`, update
  flags for `create`/`update`/`add`/`remove`, `D14`).

**Out:**
- Persistent disk Metadata Cache — owned by and shipped in the `cache` journey (D8, D47, I4).
- Catalog & Library journey (`show`/`episode`/`audiobook` lookups, `album`/`track`/`artist` library mutations; shipped in `catalog-library`, D40).

## Vocabulary

- **Playlist**, **Playlist Summary**, **Playlist Item**, **Playlist Item Entry**, **Track**, **Episode**,
  **Entity Reference**, **Resolved Match**, **Item Summary**, **get playlist**, **list playlists**,
  **list playlist items**, **add playlist items**, **remove playlist items**, **replace playlist items**,
  **create playlist**, **update playlist** (`D39`)

## Placeholders

None — all Playlists rules (`D1`–`D7`, `D9`–`D10`, `D12`–`D14`, `D32`–`D39`) are decided.

## Tests

- **Adapter tests** (`src/integrations/spotify-api/real-playlists.test.ts`): `additional_types=track,episode`,
  `POST /me/playlists`, `PUT /playlists/{id}`, `POST`/`PUT`/`DELETE /playlists/{id}/items`, `SimplifiedEpisodeObject`
  from `/search`, and `404`/`403`/network error mapping.
- **Command tests** (`src/commands/playlists.test.ts`): all 8 playlist commands (`playlist`, `playlist list`,
  `playlist items`, `playlist create`, `playlist update`, `playlist add`, `playlist replace`, `playlist remove`),
  100-URI chunking, `--uris-file` & stdin `-`, `--clear`, `--match`, raw 1-based `--index`, and fail-fast validation.
- **CLI, parse & formatter tests**: `src/cli.test.ts`, `src/test/parse.test.ts`, `src/formatters.test.ts`.
- **Scenarios:** `scenarios/playlists/01-playlist-inspect.txt`, `02-playlist-create-and-update.txt`,
  `03-playlist-item-mutations.txt`.
