# Spec: 01 — Search & Core Catalog Reads

**Journey:** [Catalog & Library](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Scenario:** [`scenarios/catalog-library/01-search-and-core-reads.txt`](../../../../../scenarios/catalog-library/01-search-and-core-reads.txt)  
**Covers:** `@CL-1` (core types + null-slot safety), `@CL-2`, `@CL-3`, `@CL-4`, `@CL-12`

## Scope

### In
- `src/catalog/nouns.ts`: `CatalogEntityType`, `SearchType`, `ArtistAlbumGroup`, `CatalogErrorCode`, `CatalogError`, `CatalogTarget`, `CatalogPagination`, `SearchInput`, `TrackFindInput`, `Track`, `Album`, `AlbumTrack`, `Artist`, `ArtistAlbum`, `CatalogPage<T>`, `SearchResults` (and typed bucket item types).
- `src/catalog/ports.ts`: `SearchCatalog`, `GetTrack`, `GetAlbum`, `ListAlbumTracks`, `GetArtist`, `ListArtistAlbums`, `SearchTopCatalogItem`.
- `src/catalog/verbs.ts`: `validateSearchInput`, `validateCatalogTarget`, `validateCatalogPagination`, `validateTrackFindInput`, `validateArtistAlbumGroups`, `parseSearchResults`, `parseTrack`, `parseAlbum`, `parseAlbumTracks`, `parseArtist`, `parseArtistAlbums`.
- `src/catalog/format.ts`: JSON and `--text` formatters with full field parity (`D1`, `I1`).
- `src/integrations/spotify-api/mock.ts`: in-memory catalog fixtures and ports for `search`, `track`, `album`, `album tracks`, `artist`, `artist albums`, plus `spotify catalog <default|empty|malformed>` world command.
- `cli/commands/catalog.ts` & `cli/commands/index.ts`: harness commands `search`, `track`, `track-find`, `album`, `album-tracks`, `artist`, `artist-albums`.

### Out
- `show`, `show episodes`, `episode`, `audiobook`, `audiobook chapters` (Slice 02).
- `saved`, `save`, `remove`, `following`, `follow`, `unfollow` (Slice 03).
- `user me`, `user top`, `track features`, `track recommendations` (Slice 04).
- Production CLI wiring into `src/integrations/spotify-api/real-catalog.ts`, `src/commands/*`, `src/formatters.ts`, and `docs/commands.md` (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **Track**, **Album**, **Album Track**, **Artist**, **Artist Album**, **Search Results**, **Entity Reference**,
  **Resolved Match**, **Item Summary**, **search**, **find track**, **get item**, **list album tracks**,
  **list artist albums**

## What it reads and writes

| Payload | Shape |
|---|---|
| `CatalogError` | `{ readonly exitCode: 1 \| 3 \| 4; readonly code: "INVALID_ARGUMENT" \| "NOT_FOUND" \| "FORBIDDEN" \| "RATE_LIMITED" \| "DEPRECATED" \| "API_ERROR" \| "NETWORK_ERROR"; readonly message: string }` |
| `CatalogTarget` | `{ readonly kind: "id"; readonly id: string } \| { readonly kind: "query"; readonly query: string }` |
| `CatalogPagination` | `{ readonly limit?: number; readonly offset?: number }` |
| `SearchInput` | `{ readonly query: string; readonly types: readonly SearchType[]; readonly limit?: number; readonly offset?: number }` |
| `TrackFindInput` | `{ readonly title: string; readonly artist: string; readonly query: string }` |
| `Track` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly album: string; readonly duration_ms: number; readonly explicit: boolean; readonly track_number?: number; readonly disc_number?: number; readonly searched?: readonly ResolvedMatch[] }` |
| `Album` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly album_type: string; readonly release_date: string; readonly total_tracks: number; readonly label?: string; readonly searched?: readonly ResolvedMatch[] }` |
| `AlbumTrack` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly duration_ms: number; readonly track_number: number; readonly disc_number: number; readonly explicit: boolean }` |
| `Artist` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly genres: readonly string[]; readonly followers: number; readonly popularity?: number; readonly searched?: readonly ResolvedMatch[] }` |
| `ArtistAlbum` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly album_type: string; readonly release_date: string; readonly total_tracks: number }` |
| `CatalogPage<T>` | `{ readonly items: readonly T[]; readonly total: number; readonly limit: number; readonly offset: number; readonly searched?: readonly ResolvedMatch[] }` |
| `SearchResults` | `{ readonly query: string; readonly types: readonly SearchType[]; readonly tracks?: CatalogPage<SearchTrack>; readonly albums?: CatalogPage<SearchAlbum>; readonly artists?: CatalogPage<SearchArtist>; readonly playlists?: CatalogPage<SearchPlaylist>; readonly shows?: CatalogPage<SearchShow>; readonly episodes?: CatalogPage<SearchEpisode>; readonly audiobooks?: CatalogPage<SearchAudiobook> }` |

## Verbs (`src/catalog/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validateCatalogPagination(input, maxLimit)` | Parses optional `limit` and `offset` as strict base-10 integers (`/^-?\d+$/`); requires `1 <= limit <= maxLimit` (`50`) and `offset >= 0` (D13, D44, I7). | `INVALID_ARGUMENT`: `--limit must be an integer between 1 and <maxLimit>` / `--offset must be a non-negative integer` |
| `validateSearchInput(raw)` | Requires non-empty trimmed `query`; splits `--type` (default `"track"`) on commas, trims/deduplicates, and checks every type is in `track, album, artist, playlist, show, episode, audiobook`; validates pagination `1..50` / `offset >= 0` (D40, D44, I7). | `INVALID_ARGUMENT`: `Usage: spotify search <query> [--type track,album,...] [--limit N] [--offset N]` / `Invalid search type "<raw>". Valid types: track, album, artist, playlist, show, episode, audiobook` / pagination errors |
| `validateCatalogTarget(raw, expectedType, usage)` | Parses `raw` via `parseEntityReference`; accepts `expectedType` URI/share URL, bare 22-char ID, or search query; rejects missing input, malformed URI/URL, or mismatched URI type (D7, D42, I3). | `INVALID_ARGUMENT`: `<usage>` / `Malformed Spotify URI: <raw>` / `Malformed Spotify URL: <raw>` / `Expected a(n) <expectedType> URI, got <actualType>` |
| `validateTrackFindInput(raw)` | Requires non-empty trimmed `--title` and `--artist`; builds `track:"<escaped>" artist:"<escaped>"` query (D44, I7). | `INVALID_ARGUMENT`: `Usage: spotify track find --title <title> --artist <artist>` |
| `validateArtistAlbumGroups(raw)` | Optional comma-separated values from `album, single, appears_on, compilation` (trimmed, deduplicated, rejecting empty tokens) (D44, I7). | `INVALID_ARGUMENT`: `Invalid --include-groups value "<raw>". Valid values: album, single, appears_on, compilation` |
| `parseSearchResults(raw, query, types)` | Validates Spotify `/search` envelope with Zod, removes `null`/`undefined` slots inside each bucket cleanly, and normalizes present buckets into `SearchResults` (D5, D44, D45, I2). | `API_ERROR`: `Invalid search response from Spotify` |
| `parseTrack(raw, searched?)` | Validates Spotify `GET /tracks/{id}` JSON with Zod into `Track`, attaching optional `searched` (D5, D42, I2). | `API_ERROR`: `Invalid track response from Spotify` |
| `parseAlbum(raw, searched?)` | Validates Spotify `GET /albums/{id}` JSON with Zod into `Album`, attaching optional `searched` (D5, D42, I2). | `API_ERROR`: `Invalid album response from Spotify` |
| `parseAlbumTracks(raw, searched?)` | Validates Spotify `GET /albums/{id}/tracks` JSON with Zod into `CatalogPage<AlbumTrack>`, dropping `null` slots and attaching optional `searched` (D5, D42, D46, I2). | `API_ERROR`: `Invalid album tracks response from Spotify` |
| `parseArtist(raw, searched?)` | Validates Spotify `GET /artists/{id}` JSON with Zod into `Artist`, attaching optional `searched` (D5, D42, I2). | `API_ERROR`: `Invalid artist response from Spotify` |
| `parseArtistAlbums(raw, searched?)` | Validates Spotify `GET /artists/{id}/albums` JSON with Zod into `CatalogPage<ArtistAlbum>`, dropping `null` slots and attaching optional `searched` (D5, D42, D46, I2). | `API_ERROR`: `Invalid artist albums response from Spotify` |

## Queries (`src/catalog/queries.ts`)

No derived queries in Slice 01 (all inspection/parsing functions validate untrusted input or external Spotify JSON and may fail with `Result`, so they live in `src/catalog/verbs.ts`).

## Harness

| Command | Kind | What it does |
|---|---|---|
| `search <query> [--type <types>] [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Validates search input, calls `GET /search`, removes `null` slots via `parseSearchResults`, and prints JSON or `--text`. |
| `track <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`track` URI/URL/ID/query), calls `GET /tracks/{id}`, validates via `parseTrack`, and prints JSON or `--text`. |
| `track-find --title <title> --artist <artist> [--text[=true\|false]]` | domain | Validates title/artist, calls `GET /search` (`type=track`, `limit=10` to skip leading `null` slots), returns normalized `Track` or `NOT_FOUND`. |
| `album <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`album` URI/URL/ID/query), calls `GET /albums/{id}`, validates via `parseAlbum`, and prints JSON or `--text`. |
| `album-tracks <target> [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Resolves `<target>`, validates pagination, calls `GET /albums/{id}/tracks`, validates via `parseAlbumTracks`, and prints JSON or `--text`. |
| `artist <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`artist` URI/URL/ID/query), calls `GET /artists/{id}`, validates via `parseArtist`, and prints JSON or `--text`. |
| `artist-albums <target> [--include-groups <groups>] [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Resolves `<target>`, validates pagination and optional `--include-groups`, calls `GET /artists/{id}/albums`, validates via `parseArtistAlbums`, and prints JSON or `--text`. |
| `spotify catalog <default\|empty\|malformed>` | world | Switches the Spotify mock's catalog response mode (default fixtures, empty lists/buckets, or malformed JSON). |

## Placeholders

None — all Slice 01 rules (`D1`, `D2`, `D5`, `D6`, `D7`, `D10`, `D13`, `D16`, `D40`–`D42`, `D44`–`D46`) are decided.

## Tests

- `src/catalog/catalog.test.ts`: pure unit tests covering `validateSearchInput`, `validateCatalogTarget`, `validateCatalogPagination`, `validateTrackFindInput`, `validateArtistAlbumGroups`, `parseSearchResults` (including `null` slot removal), `parseTrack`, `parseAlbum`, `parseAlbumTracks`, `parseArtist`, `parseArtistAlbums`, and JSON/`--text` formatters.
- `scenarios/catalog-library/01-search-and-core-reads.txt`: end-to-end harness acceptance scenario replayed by `bun run harness run scenarios` and `bun test`.
