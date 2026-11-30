# Spec: 02 — Shows, Episodes & Audiobooks

**Journey:** [Catalog & Library](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Scenario:** [`scenarios/catalog-library/02-shows-episodes-and-audiobooks.txt`](../../../../scenarios/catalog-library/02-shows-episodes-and-audiobooks.txt)  
**Covers:** `@CL-1` (`audiobook` search), `@CL-5`, `@CL-6`, `@CL-7`, `@CL-12`

## Scope

### In
- `src/shared/entity.ts`: add `"audiobook"` variant (`{ type: "audiobook", id, name, authors }`) to `ItemSummary` (and update exhaustive switches in `src/playback/format.ts`, `src/playlists/format.ts`, and `src/formatters.ts`).
- `src/catalog/nouns.ts`: `CatalogShow`, `CatalogEpisode`, `CatalogAudiobook`, `Chapter`.
- `src/catalog/ports.ts`: `GetShow`, `ListShowEpisodes`, `GetEpisode`, `GetAudiobook`, `ListAudiobookChapters`.
- `src/catalog/verbs.ts`: `parseShow`, `parseShowEpisodes`, `parseEpisode`, `parseAudiobook`, `parseAudiobookChapters`.
- `src/catalog/format.ts`: `formatShowLines`, `formatShowEpisodesLines`, `formatEpisodeLines`, `formatAudiobookLines`, `formatAudiobookChaptersLines` (JSON and `--text` with full field parity, `D1`, `I1`).
- `src/integrations/spotify-api/mock.ts`: in-memory fixtures and ports for `getShow`, `listShowEpisodes`, `getEpisode`, `getAudiobook`, `listAudiobookChapters`, and `searchTopCatalogItem` for `"audiobook"`.
- `cli/commands/catalog.ts` & `cli/commands/index.ts`: harness commands `show`, `show-episodes`, `episode`, `audiobook`, `audiobook-chapters`.

### Out
- Saved lists & `/me/library` mutations for tracks, albums, shows, episodes, audiobooks, and followed artists (Slice 03).
- User profile, top items, and deprecated track endpoints (Slice 04).
- Production CLI wiring into `src/integrations/spotify-api/real-catalog.ts`, `src/commands/*`, `src/formatters.ts`, and `docs/commands.md` (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **Show / Episode / Audiobook**, **Chapter**, **Search Results**, **Entity Reference**, **Resolved Match**,
  **Item Summary**, **get item**, **search**

## What it reads and writes

| Payload | Shape |
|---|---|
| `CatalogShow` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly publisher: string; readonly description: string; readonly total_episodes: number; readonly explicit: boolean; readonly searched?: readonly ResolvedMatch[] }` |
| `CatalogEpisode` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly show?: string; readonly description: string; readonly duration_ms: number; readonly release_date: string; readonly explicit: boolean; readonly searched?: readonly ResolvedMatch[] }` |
| `CatalogAudiobook` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly authors: readonly string[]; readonly narrators: readonly string[]; readonly publisher: string; readonly description: string; readonly total_chapters: number; readonly explicit: boolean; readonly searched?: readonly ResolvedMatch[] }` |
| `Chapter` | `{ readonly id: string; readonly uri: string; readonly name: string; readonly chapter_number: number; readonly description: string; readonly duration_ms: number; readonly release_date: string; readonly explicit: boolean }` |

## Verbs (`src/catalog/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `parseShow(raw, searched?)` | Validates Spotify `GET /shows/{id}` JSON with Zod into `CatalogShow`, attaching optional `searched` (D5, D40, D42, I2). | `API_ERROR`: `Invalid show response from Spotify` |
| `parseShowEpisodes(raw, searched?)` | Validates Spotify `GET /shows/{id}/episodes` page JSON with Zod into `CatalogPage<CatalogEpisode>`, dropping `null` slots cleanly and attaching optional `searched` (D5, D40, D42, I2). | `API_ERROR`: `Invalid show episodes response from Spotify` |
| `parseEpisode(raw, searched?)` | Validates Spotify `GET /episodes/{id}` JSON with Zod into `CatalogEpisode`, attaching optional `searched` (D5, D40, D42, I2). | `API_ERROR`: `Invalid episode response from Spotify` |
| `parseAudiobook(raw, searched?)` | Validates Spotify `GET /audiobooks/{id}` JSON with Zod into `CatalogAudiobook`, attaching optional `searched` (D5, D40, D42, I2). | `API_ERROR`: `Invalid audiobook response from Spotify` |
| `parseAudiobookChapters(raw, searched?)` | Validates Spotify `GET /audiobooks/{id}/chapters` page JSON with Zod into `CatalogPage<Chapter>`, dropping `null` slots cleanly and attaching optional `searched` (D5, D40, D42, D45, I2). | `API_ERROR`: `Invalid audiobook chapters response from Spotify` |

## Queries (`src/catalog/queries.ts`)

No derived queries in Slice 02.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `show <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`show` URI/URL/ID/query), calls `GET /shows/{id}`, validates via `parseShow`, and prints JSON or `--text`. |
| `show-episodes <target> [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Resolves `<target>`, validates pagination, calls `GET /shows/{id}/episodes`, validates via `parseShowEpisodes`, and prints JSON or `--text`. |
| `episode <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`episode` URI/URL/ID/query), calls `GET /episodes/{id}`, validates via `parseEpisode`, and prints JSON or `--text`. |
| `audiobook <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`audiobook` URI/URL/ID/query), calls `GET /audiobooks/{id}`, validates via `parseAudiobook`, and prints JSON or `--text`. |
| `audiobook-chapters <target> [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Resolves `<target>`, validates pagination, calls `GET /audiobooks/{id}/chapters`, validates via `parseAudiobookChapters`, and prints JSON or `--text`. |

## Placeholders

None — all Slice 02 rules (`D1`, `D2`, `D5`, `D6`, `D7`, `D10`, `D13`, `D40`, `D42`, `D44`, `D45`) are decided.

## Tests

- `src/catalog/catalog.test.ts`: pure unit tests for `parseShow`, `parseShowEpisodes`, `parseEpisode`, `parseAudiobook`, `parseAudiobookChapters`, `null`-slot safety, and JSON/`--text` formatters.
- `scenarios/catalog-library/02-shows-episodes-and-audiobooks.txt`: end-to-end harness acceptance scenario replayed by `bun run harness run scenarios` and `bun test`.
