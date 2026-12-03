# Spec: 03 — Library & Follow Management

**Journey:** [Catalog & Library](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Scenario:** [`scenarios/catalog-library/03-library-and-follow-management.txt`](../../../../../scenarios/catalog-library/03-library-and-follow-management.txt)  
**Covers:** `@CL-8`, `@CL-9`, `@CL-12`

## Scope

### In
- `src/catalog/nouns.ts`: `SavedItem<T>`, `FollowedArtistsPage`, `FollowingPagination`, `ValidatedLibraryInput`, `ResolvedLibraryItem`, `LibraryMutationStatus`, `LibraryMutationResult`.
- `src/catalog/ports.ts`: `ListSavedTracks`, `ListSavedAlbums`, `ListSavedShows`, `ListSavedEpisodes`, `ListSavedAudiobooks`, `ListFollowedArtists`, `SaveLibraryItems`, `RemoveLibraryItems`, `LookupCatalogItemSummary`.
- `src/catalog/verbs.ts`: `validateFollowingPagination`, `parseCatalogBatchLines`, `validateLibraryInputs`, `dedupeLibraryItems`, `chunkLibraryUris`, `parseSavedTracks`, `parseSavedAlbums`, `parseSavedShows`, `parseSavedEpisodes`, `parseSavedAudiobooks`, `parseFollowedArtists`.
- `src/catalog/format.ts`: `formatSavedTracksLines`, `formatSavedAlbumsLines`, `formatSavedShowsLines`, `formatSavedEpisodesLines`, `formatSavedAudiobooksLines`, `formatFollowedArtistsLines`, `formatLibraryMutationLines` (JSON and `--text` with full field parity, `D1`, `I1`).
- `src/integrations/spotify-api/mock.ts`: in-memory fixtures and ports for saved lists, followed artists (`--after` cursor), `PUT`/`DELETE /me/library?uris=...` (validating `<= 40` URIs per call, `I5`), and `lookupCatalogItemSummary`.
- `cli/commands/catalog.ts` & `cli/commands/index.ts`: harness commands `track-saved`, `album-saved`, `show-saved`, `episode-saved`, `audiobook-saved`, `artist-following`, `track-save`, `track-remove`, `album-save`, `album-remove`, `show-save`, `show-remove`, `episode-save`, `episode-remove`, `audiobook-save`, `audiobook-remove`, `artist-follow`, `artist-unfollow`.

### Out
- User profile (`user me`), top items (`user top`), and deprecated track endpoints (`track features`, `track recommendations`) (Slice 04).
- Production CLI wiring into `src/integrations/spotify-api/real-catalog.ts`, `src/commands/*`, `src/formatters.ts`, and `docs/commands.md` (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **Track**, **Album**, **Artist**, **Show / Episode / Audiobook**, **Saved Item**, **Entity Reference**,
  **Resolved Match**, **Item Summary**, **list saved**, **save**, **remove**, **list following**, **follow**, **unfollow**

## What it reads and writes

| Payload | Shape |
|---|---|
| `SavedItem<T>` | `{ readonly added_at?: string; readonly item: T }` |
| `FollowingPagination` | `{ readonly limit?: number; readonly after?: string }` |
| `FollowedArtistsPage` | `{ readonly items: readonly Artist[]; readonly total: number; readonly limit: number; readonly after?: string }` |
| `ValidatedLibraryInput` | `{ readonly kind: "id"; readonly id: string; readonly uri: string } \| { readonly kind: "query"; readonly query: string }` |
| `ResolvedLibraryItem` | `{ readonly type: CatalogEntityType; readonly id: string; readonly uri: string; readonly summary?: ItemSummary }` |
| `LibraryMutationStatus` | `"saved" \| "removed" \| "followed" \| "unfollowed"` |
| `LibraryMutationResult` | `{ readonly status: LibraryMutationStatus; readonly uris: readonly string[]; readonly ids: readonly string[]; readonly items?: readonly ItemSummary[]; readonly searched?: readonly ResolvedMatch[] }` |

## Verbs (`src/catalog/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validateFollowingPagination(input)` | Validates `--limit` (`1..50`, strict integer) and optional non-empty `--after <artist_id>` cursor (D13, D44, I7). | `INVALID_ARGUMENT`: `--limit must be an integer between 1 and 50` / `--after cannot be empty` |
| `parseCatalogBatchLines(content)` | Splits on `/\r?\n/`, trims whitespace, drops blank lines and `#` comments (D10, D43). | *(pure list)* |
| `validateLibraryInputs(rawInputs, expectedType, usage)` | Rejects empty list; parses each token with `parseEntityReference`; allows matching URI/share URL, bare 22-char ID, or search query; rejects malformed URI/URL or mismatched URI type (D7, D43, I3, I7). | `INVALID_ARGUMENT`: `<usage>` / `Malformed Spotify URI: ...` / `Malformed Spotify URL: ...` / `Expected a(n) <expectedType> URI, got <actualType>` |
| `dedupeLibraryItems(items)` | Deduplicates resolved items by `uri`, preserving first-seen order (D43). | *(pure list)* |
| `chunkLibraryUris(uris, maxSize)` | Partitions `uris` into sequential chunks of at most `maxSize` (`40`, D43, I5). | *(pure chunks)* |
| `parseSavedTracks(raw)` | Validates `GET /me/tracks` JSON into `CatalogPage<SavedItem<Track>>`, dropping explicit `null` slots and rejecting missing keys (D5, D46, I2). | `API_ERROR`: `Invalid saved tracks response from Spotify` |
| `parseSavedAlbums(raw)` | Validates `GET /me/albums` JSON into `CatalogPage<SavedItem<Album>>`, dropping explicit `null` slots and rejecting missing keys (D5, D46, I2). | `API_ERROR`: `Invalid saved albums response from Spotify` |
| `parseSavedShows(raw)` | Validates `GET /me/shows` JSON into `CatalogPage<SavedItem<Show>>`, dropping explicit `null` slots and rejecting missing keys (D5, D40, D46, I2). | `API_ERROR`: `Invalid saved shows response from Spotify` |
| `parseSavedEpisodes(raw)` | Validates `GET /me/episodes` JSON into `CatalogPage<SavedItem<Episode>>`, dropping explicit `null` slots and rejecting missing keys (D5, D40, D46, I2). | `API_ERROR`: `Invalid saved episodes response from Spotify` |
| `parseSavedAudiobooks(raw)` | Validates `GET /me/audiobooks` JSON into `CatalogPage<SavedItem<Audiobook>>`, dropping `null` slots (D5, D40, D46, I2). | `API_ERROR`: `Invalid saved audiobooks response from Spotify` |
| `parseFollowedArtists(raw)` | Validates `GET /me/following?type=artist` JSON into `FollowedArtistsPage`, preserving cursor `after` and dropping `null` slots (D5, D41, I2). | `API_ERROR`: `Invalid followed artists response from Spotify` |

## Queries (`src/catalog/queries.ts`)

No derived queries in Slice 03.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `<track\|album\|show\|episode\|audiobook>-saved [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Validates pagination, calls `GET /me/<plural>`, parses saved items, and prints JSON or `--text`. |
| `artist-following [--limit <1-50>] [--after <artist_id>] [--text[=true\|false]]` | domain | Validates cursor pagination, calls `GET /me/following?type=artist`, parses `FollowedArtistsPage`, and prints JSON or `--text`. |
| `<track\|album\|show\|episode\|audiobook>-<save\|remove> [<item>...] [--uris-file <path>] [-] [--text[=true\|false]]` | domain | Reads positional + `--uris-file` + stdin `-`, validates & resolves items, deduplicates URIs, sends 40-URI `PUT`/`DELETE /me/library` chunks, performs best-effort enrichment, and prints `{ status, uris, ids, items?, searched? }` in JSON or `--text`. |
| `artist-<follow\|unfollow> [<item>...] [--uris-file <path>] [-] [--text[=true\|false]]` | domain | Same batch/dedupe/40-URI `/me/library` chunking and enrichment flow with `status: "followed"` / `"unfollowed"`. |

## Placeholders

None — all Slice 03 rules (`D1`, `D3`, `D5`, `D7`, `D9`, `D10`, `D12`, `D13`, `D40`, `D41`, `D43`, `D44`) are decided.

## Tests

- `src/catalog/catalog.test.ts`: pure unit tests for `validateFollowingPagination`, `parseCatalogBatchLines`, `validateLibraryInputs`, `dedupeLibraryItems`, `chunkLibraryUris`, all 6 saved/following parsers, and JSON/`--text` formatters.
- `scenarios/catalog-library/03-library-and-follow-management.txt`: end-to-end harness acceptance scenario replayed by `bun run harness run scenarios` and `bun test`.
