# Plan: Catalog & Library

How the **Catalog & Library** journey is built. What it must do is in [acceptance criteria](acceptance-criteria.md);
decisions and invariants live in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md).

## Sources

- [Existing commands](../../../src/commands/): `search.ts`, `tracks.ts`, `albums.ts`, `user.ts`, `index.ts`.
- [Existing Spotify API wrappers](../../../src/api/): `search.ts`, `tracks.ts`, `albums.ts`, `user.ts`, `batch.ts`.
- [Recorded fixtures](../../../fixtures/): `track.json`, `album.json`, `album-tracks.json`, `saved-tracks.json`, `saved-albums.json`, `search-tracks.json`, `search-albums.json`, `search-artists.json`, `search-playlists.json`, `me.json`, `top-tracks.json`, `top-artists.json`, `following.json`, `audio-features-error.json`, `recommendations-error.json`.
- Design session (2026-11-29): recorded `D40`–`D45`, resolved `U6`.

## Contexts, verbs and queries

Every catalog and library verb lives in a single `src/catalog/` bounded context so the shared catalog nouns (`Track`,
`Album`, `Artist`, `Show`, `Episode`, `Audiobook`, `Chapter`, `UserProfile`, `SearchResults`, `AudioFeatures`,
`Recommendations`) are modeled once without cross-context imports. `src/shared/entity.ts` is reused for entity
reference parsing, `ItemSummary`, and `ResolvedMatch`.

| Context | Nouns | Verbs | Queries | Harness commands |
|---|---|---|---|---|
| `src/catalog/` | `CatalogEntityType`, `SearchType`, `ArtistAlbumGroup`, `CatalogTarget`, `CatalogPagination`, `FollowingPagination`, `CatalogError`, `CatalogTrack`, `CatalogAlbum`, `CatalogArtist`, `CatalogShow`, `CatalogEpisode`, `CatalogAudiobook`, `Chapter`, `SearchResults`, `CatalogPage<T>`, `SavedItem<T>`, `FollowedArtistsPage`, `LibraryMutationResult`, `UserProfile`, `TopItemsPage`, `AudioFeatures`, `Recommendations` | `validateSearchInput`, `validateCatalogTarget`, `validateCatalogPagination`, `validateFollowingPagination`, `validateArtistAlbumGroups`, `validateTrackFindInput`, `validateTopInput`, `validateRecommendationsInput`, `parseCatalogBatchLines`, `validateLibraryInputs`, `dedupeLibraryItems`, `chunkLibraryUris`, `parseSearchResults`, `parseTrack`, `parseAlbum`, `parseAlbumTracks`, `parseArtist`, `parseArtistAlbums`, `parseShow`, `parseShowEpisodes`, `parseEpisode`, `parseAudiobook`, `parseAudiobookChapters`, `parseSavedTracks`, `parseSavedAlbums`, `parseSavedShows`, `parseSavedEpisodes`, `parseSavedAudiobooks`, `parseFollowedArtists`, `parseUserProfile`, `parseTopItems`, `parseAudioFeatures`, `parseRecommendations` | *(none)* | `search`, `track`, `track-find`, `album`, `album-tracks`, `artist`, `artist-albums`, `show`, `show-episodes`, `episode`, `audiobook`, `audiobook-chapters`, `track-saved`, `album-saved`, `show-saved`, `episode-saved`, `audiobook-saved`, `artist-following`, `track-save`, `track-remove`, `album-save`, `album-remove`, `show-save`, `show-remove`, `episode-save`, `episode-remove`, `audiobook-save`, `audiobook-remove`, `artist-follow`, `artist-unfollow`, `user-me`, `user-top`, `track-features`, `track-recommendations` |
| `src/shared/` | `EntityType`, `EntityReference`, `ItemSummary`, `ResolvedMatch` | `parseEntityReference` | — | *(reused across target and library input parsing)* |

## External systems

Every system outside ours is mocked in `src/integrations/<system>/`; world commands make it do what the journey needs.

| System | What we need from it | World commands |
|---|---|---|
| `spotify-api` | Catalog search (`GET /search`), single/child entity reads (`GET /tracks/{id}`, `/albums/{id}`, `/albums/{id}/tracks`, `/artists/{id}`, `/artists/{id}/albums`, `/shows/{id}`, `/shows/{id}/episodes`, `/episodes/{id}`, `/audiobooks/{id}`, `/audiobooks/{id}/chapters`), saved/followed reads (`GET /me/tracks`, `/me/albums`, `/me/shows`, `/me/episodes`, `/me/audiobooks`, `/me/following`), library mutations (`PUT`/`DELETE /me/library?uris=...`), user profile/top (`GET /me`, `/me/top/{type}`), deprecated endpoints (`GET /audio-features/{id}`, `/recommendations`), and `404`/`403`/`429`/malformed/network error injection | `spotify catalog <default\|empty\|malformed>`, `spotify search-empty`, `spotify lookup-fail`, `spotify next-status <status>`, `spotify next-timeout`, `spotify last-query`, `spotify queries`, `spotify clear-queries`, `spotify calls` |
| `local-store` | Reading `--uris-file <path>` (including missing/unreadable errors) | `store write-file <path> <content...>`, `store write-bulk-uris <path> <count>`, `store remove-file <path>` |
| `terminal` | Reading piped stdin `-` | `terminal stdin <content...>` |

## Slices

Each slice is one capability, wired through every part of the system (harness commands, verbs, ports, mocks) with a
scenario. The first is the **tracer bullet**: the narrowest path a user would recognize, and nothing else. Each later
slice adds one capability.

### Done

1. **01: Search & Core Catalog Reads** *(tracer bullet)* — `search` (with null-slot removal), `track`, `track find`, `album`, `album tracks`, `artist`, and `artist albums` (`--include-groups`), including search-then-act resolution, strict pagination, malformed/API/network error mapping, and JSON/`--text` parity. Covers `CL-1`, `CL-2`, `CL-3`, `CL-4`, `CL-12`. ([spec](specs/01-search-and-core-reads/spec.md))
2. **02: Shows, Episodes & Audiobooks** — `show`, `show episodes`, `episode`, `audiobook`, `audiobook chapters`, plus `audiobook` bucket support in `search`. Covers `CL-1` (`audiobook`), `CL-5`, `CL-6`, `CL-7`, `CL-12`. ([spec](specs/02-shows-episodes-and-audiobooks/spec.md))
3. **03: Library & Follow Management** — `track|album|show|episode|audiobook saved|save|remove` and `artist following|follow|unfollow` with `--uris-file`, stdin `-`, deduplication, 40-URI `/me/library` chunking (`I5`), cursor pagination (`--after`), and best-effort enrichment (`I8`). Covers `CL-8`, `CL-9`, `CL-12`. ([spec](specs/03-library-and-follow-management/spec.md))
4. **04: User Profile, Top Items & Deprecated Endpoints** — `user me` (`me`), `user top` (`top <artists|tracks>` with shorthand `--time-range` normalization), `track features`, and `track recommendations` (`403`/`404` → `DEPRECATED`). Covers `CL-10`, `CL-11`, `CL-12`. ([spec](specs/04-user-and-deprecated/spec.md))
5. **05: Production CLI Wiring & Docs** — Wire `src/integrations/spotify-api/real-catalog.ts`, `src/commands/catalog.ts` (plus thin re-exports in `{search,tracks,albums,user}.ts` and registration in `index.ts`), `src/formatters.ts`, and `docs/commands.md` onto `src/catalog/` with canonical groups and top-level `me`/`top`/`follow`/`unfollow`/`following` shortcuts. Covers `CL-1`–`CL-12`. ([spec](specs/05-cli-wiring/spec.md))

### Next

*(None — all planned Catalog & Library slices are complete.)*

## Deferred

- `GET /me/library/contains` check command (`library check` / `<type> check`) — deferred per design session (2026-11-29).
- `--market <iso>` override flag (`Not Yet in Scope`, D13).
- `--all` automatic multi-page pagination (`Not Yet in Scope`, D13).
- Persistent disk LRU cache (`~/.spotify-cli/cache.json`) — owned by the `cache` journey (D8, I4).
- Removed Feb 2026 dev-mode artist endpoints (`/artists/{id}/top-tracks`, `/artists/{id}/related-artists`) (D3, D41).
