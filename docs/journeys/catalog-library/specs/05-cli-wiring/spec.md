# Spec: 05 — Production CLI Wiring & Docs

**Journey:** [Catalog & Library](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Covers:** `@CL-1`–`@CL-12` (D1, D3, D4, D5, D6, D7, D9, D10, D12, D13, D14, D16, D40–D46, I1–I3, I5, I7, I8)

## Scope

### In
- `src/integrations/spotify-api/real-catalog.ts` & `real-catalog.test.ts`: real Spotify Web API adapter implementing all 25 `src/catalog/ports.ts` ports over `FetchFn` (using `limit: 10` on search-then-act to skip leading `null` slots, translating `403`/`404` on `/audio-features/{id}` and `/recommendations` into `DEPRECATED`, preserving `RATE_LIMITED`/`NOT_FOUND`/`FORBIDDEN`/`NETWORK_ERROR`, and rethrowing `ExitCode.AUTH`).
- `src/commands/catalog.ts` & `src/commands/catalog.test.ts`: injectable `createCatalogCommands` factory implementing all catalog, library, follow, user, and deprecated CLI command handlers with strict flag/arity validation (`rejectUnsupportedFlags`, `rejectExtraPositionals`), `--uris-file` + stdin `-`, 40-URI `/me/library` chunking (`I5`), and `try/catch`-guarded best-effort enrichment (`I8`).
- `src/commands/search.ts`, `src/commands/tracks.ts`, `src/commands/albums.ts`, `src/commands/user.ts`: thin exports delegating to `src/commands/catalog.ts`.
- `src/commands/index.ts`: register canonical `artist` (`artist`, `artist albums`, `artist follow`, `artist unfollow`, `artist following`), `show` (`show`, `show episodes`, `show saved`, `show save`, `show remove`), `episode` (`episode`, `episode saved`, `episode save`, `episode remove`), `audiobook` (`audiobook`, `audiobook chapters`, `audiobook saved`, `audiobook save`, `audiobook remove`), and `user` (`user me`, `user top`) command groups alongside existing `search`, `track`, `album`, and top-level `me`/`top`/`follow`/`unfollow`/`following` shortcuts (`D40`, `D41`).
- `src/formatters.ts` & `src/formatters.test.ts`: Zod-validated delegation to `src/catalog/format.ts` formatters with safe fallbacks for raw Spotify payloads (`D1`, `D5`, `I1`, `I2`).
- `docs/commands.md`: document all new `artist`, `show`, `episode`, `audiobook`, and `user` commands, `--uris-file`/stdin `-` batch inputs, `--time-range`, `--include-groups`, and `audiobook` search type.

### Out
- Disk LRU metadata cache integration — owned by and shipped in the `cache` journey (`D8`, `D47`, `I4`).
- `GET /me/library/contains` check command (Deferred in `plan.md`).

## Vocabulary

Uses all Catalog & Library Terminology: **Track**, **Album**, **Album Track**, **Artist**, **Artist Album**,
**Show / Episode / Audiobook**, **Chapter**, **Saved Item**, **Search Results**, **User Profile**, **Audio Features**,
**Recommendations**, **Entity Reference**, **Resolved Match**, **Item Summary**, **search**, **find track**, **get item**,
**list album tracks**, **list artist albums**, **list show episodes**, **list audiobook chapters**, **list saved**,
**save**, **remove**, **list following**, **follow**, **unfollow**, **get user profile**, **list top**,
**get audio features**, **get recommendations**.

## Production CLI Commands

| Command | Handler | Formatter |
|---|---|---|
| `search <query> [--type ...] [--limit N] [--offset N]` | `searchCommand` | `formatSearch` |
| `track <target>` | `trackCommand` | `formatTrack` |
| `track find --title <t> --artist <a>` | `trackFindCommand` | `formatTrack` |
| `track saved [--limit N] [--offset N]` | `savedTracksCommand` | `formatSavedTracks` |
| `track save [<item>...] [--uris-file <path>] [-]` | `saveTracksCommand` | `formatTrackSave` |
| `track remove [<item>...] [--uris-file <path>] [-]` | `removeTracksCommand` | `formatTrackRemove` |
| `track features <target>` | `audioFeaturesCommand` | `formatAudioFeatures` |
| `track recommendations [--seed-tracks ...] [--seed-artists ...] [--seed-genres ...] [--limit N]` | `recommendationsCommand` | `formatRecommendations` |
| `album <target>` | `albumCommand` | `formatAlbum` |
| `album tracks <target> [--limit N] [--offset N]` | `albumTracksCommand` | `formatAlbumTracks` |
| `album saved [--limit N] [--offset N]` | `savedAlbumsCommand` | `formatSavedAlbums` |
| `album save [<item>...] [--uris-file <path>] [-]` | `saveAlbumsCommand` | `formatAlbumSave` |
| `album remove [<item>...] [--uris-file <path>] [-]` | `removeAlbumsCommand` | `formatAlbumRemove` |
| `artist <target>` | `artistCommand` | `formatArtist` |
| `artist albums <target> [--include-groups ...] [--limit N] [--offset N]` | `artistAlbumsCommand` | `formatArtistAlbums` |
| `artist following [--limit N] [--after <id>]` (and `following`) | `followingCommand` | `formatFollowing` |
| `artist follow [<item>...] [--uris-file <path>] [-]` (and `follow`) | `followCommand` | `formatFollow` |
| `artist unfollow [<item>...] [--uris-file <path>] [-]` (and `unfollow`) | `unfollowCommand` | `formatUnfollow` |
| `show <target>` | `showCommand` | `formatShow` |
| `show episodes <target> [--limit N] [--offset N]` | `showEpisodesCommand` | `formatShowEpisodes` |
| `show saved [--limit N] [--offset N]` | `savedShowsCommand` | `formatSavedShows` |
| `show save [<item>...] [--uris-file <path>] [-]` | `saveShowsCommand` | `formatLibraryMutation` |
| `show remove [<item>...] [--uris-file <path>] [-]` | `removeShowsCommand` | `formatLibraryMutation` |
| `episode <target>` | `episodeCommand` | `formatEpisode` |
| `episode saved [--limit N] [--offset N]` | `savedEpisodesCommand` | `formatSavedEpisodes` |
| `episode save [<item>...] [--uris-file <path>] [-]` | `saveEpisodesCommand` | `formatLibraryMutation` |
| `episode remove [<item>...] [--uris-file <path>] [-]` | `removeEpisodesCommand` | `formatLibraryMutation` |
| `audiobook <target>` | `audiobookCommand` | `formatAudiobook` |
| `audiobook chapters <target> [--limit N] [--offset N]` | `audiobookChaptersCommand` | `formatAudiobookChapters` |
| `audiobook saved [--limit N] [--offset N]` | `savedAudiobooksCommand` | `formatSavedAudiobooks` |
| `audiobook save [<item>...] [--uris-file <path>] [-]` | `saveAudiobooksCommand` | `formatLibraryMutation` |
| `audiobook remove [<item>...] [--uris-file <path>] [-]` | `removeAudiobooksCommand` | `formatLibraryMutation` |
| `user me` (and `me`) | `meCommand` | `formatMe` |
| `user top <artists\|tracks> [--time-range ...] [--limit N] [--offset N]` (and `top`) | `topCommand` | `formatTop` |

## Placeholders

None — all Catalog & Library rules (`D1`, `D3`–`D7`, `D9`–`D10`, `D12`–`D14`, `D16`, `D40`–`D46`) are decided.

## Tests

- `src/integrations/spotify-api/real-catalog.test.ts`: verifies real adapter HTTP endpoints, params (`limit: 10` search-then-act, `/me/library?uris=...`, `include_groups`, `time_range`), `403`/`404` → `DEPRECATED`, `429` → `RATE_LIMITED`, and auth error rethrow.
- `src/commands/catalog.test.ts`: end-to-end production CLI handler tests backed by `SpotifyApiMock` covering all 34 commands, `--uris-file`/stdin `-`, 40-URI chunking, best-effort enrichment throw safety, strict flag/arity validation, and error code propagation.
- `src/formatters.test.ts`: verifies normalized Catalog & Library `--text` formatting alongside legacy raw Spotify fallbacks.
