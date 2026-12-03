# Spec: 04 — User Profile, Top Items & Deprecated Endpoints

**Journey:** [Catalog & Library](../../acceptance-criteria.md) · **Plan:** [plan](../../plan.md)  
**Scenario:** [`scenarios/catalog-library/04-user-and-deprecated.txt`](../../../../../scenarios/catalog-library/04-user-and-deprecated.txt)  
**Covers:** `@CL-10`, `@CL-11`, `@CL-12`

## Scope

### In
- `src/catalog/nouns.ts`: `UserProfile`, `TopType`, `TopTimeRange`, `TopInput`, `TopItemsPage`, `AudioFeatures`, `RecommendationsInput`, `Recommendations`.
- `src/catalog/ports.ts`: `GetCurrentUser`, `GetTopItems`, `GetAudioFeatures`, `GetRecommendations`.
- `src/catalog/verbs.ts`: `validateTopInput`, `validateRecommendationsInput`, `parseUserProfile`, `parseTopItems`, `parseAudioFeatures`, `parseRecommendations`.
- `src/catalog/format.ts`: `formatUserProfileLines`, `formatTopItemsLines`, `formatAudioFeaturesLines`, `formatRecommendationsLines` (JSON and `--text` with full field parity, `D1`, `I1`).
- `src/integrations/spotify-api/mock.ts`: in-memory fixtures and ports for `getCurrentUser`, `getTopItems`, `getAudioFeatures` (`403`/`404` → `DEPRECATED`), and `getRecommendations` (`403`/`404` → `DEPRECATED`).
- `cli/commands/catalog.ts` & `cli/commands/index.ts`: harness commands `user-me`, `user-top`, `track-features`, `track-recommendations`.

### Out
- Production CLI wiring into `src/integrations/spotify-api/real-catalog.ts`, `src/commands/*`, `src/formatters.ts`, and `docs/commands.md` (Slice 05).

## Vocabulary

The Terminology this slice uses.

- **User Profile**, **Track**, **Artist**, **Audio Features**, **Recommendations**, **Entity Reference**,
  **Resolved Match**, **get user profile**, **list top**, **get audio features**, **get recommendations**

## What it reads and writes

| Payload | Shape |
|---|---|
| `UserProfile` | `{ readonly id: string; readonly uri: string; readonly display_name: string; readonly email?: string; readonly country?: string; readonly product?: string; readonly followers: number }` |
| `TopType` | `"artists" \| "tracks"` |
| `TopTimeRange` | `"short_term" \| "medium_term" \| "long_term"` |
| `TopInput` | `{ readonly type: TopType; readonly timeRange?: TopTimeRange; readonly limit?: number; readonly offset?: number }` |
| `TopItemsPage` | `{ readonly type: "tracks"; readonly items: readonly Track[]; readonly total: number; readonly limit: number; readonly offset: number } \| { readonly type: "artists"; readonly items: readonly Artist[]; readonly total: number; readonly limit: number; readonly offset: number }` |
| `AudioFeatures` | `{ readonly id: string; readonly uri: string; readonly danceability: number; readonly energy: number; readonly valence: number; readonly tempo: number; readonly loudness: number; readonly key: number; readonly mode: number; readonly acousticness: number; readonly instrumentalness: number; readonly liveness: number; readonly speechiness: number; readonly duration_ms: number; readonly time_signature: number; readonly searched?: readonly ResolvedMatch[] }` |
| `RecommendationsInput` | `{ readonly seedTracks?: readonly string[]; readonly seedArtists?: readonly string[]; readonly seedGenres?: readonly string[]; readonly limit?: number }` |
| `Recommendations` | `{ readonly tracks: readonly Track[] }` |

## Verbs (`src/catalog/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validateTopInput(raw)` | Requires `type` `"artists"` or `"tracks"`; normalizes optional `--time-range` (`short\|medium\|long` and `short_term\|medium_term\|long_term` → `*_term`); validates pagination `1..50` / `offset >= 0` (D41, D44, I7). | `INVALID_ARGUMENT`: `Usage: spotify user top <artists\|tracks> [--time-range short\|medium\|long] [--limit N] [--offset N]` / `Invalid --time-range "<raw>". Must be short, medium, long, short_term, medium_term, or long_term` / pagination errors |
| `validateRecommendationsInput(raw)` | Parses optional comma-separated `--seed-tracks`, `--seed-artists`, `--seed-genres` (rejecting empty tokens); requires at least one seed; validates `--limit` `1..100` (D3, D44, I7). | `INVALID_ARGUMENT`: `Usage: spotify track recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>]` / `--limit must be an integer between 1 and 100` |
| `parseUserProfile(raw)` | Validates `GET /me` JSON into `UserProfile` (D5, D41, I2). | `API_ERROR`: `Invalid user profile response from Spotify` |
| `parseTopItems(raw, type)` | Validates `GET /me/top/{type}` JSON into `TopItemsPage`, dropping `null` slots cleanly (D5, D41, I2). | `API_ERROR`: `Invalid top items response from Spotify` |
| `parseAudioFeatures(raw, searched?)` | Validates `GET /audio-features/{id}` JSON into `AudioFeatures`, attaching optional `searched` (D3, D5, D45, I2). | `API_ERROR`: `Invalid audio features response from Spotify` |
| `parseRecommendations(raw)` | Validates `GET /recommendations` JSON into `Recommendations`, dropping `null` slots cleanly (D3, D5, D45, I2). | `API_ERROR`: `Invalid recommendations response from Spotify` |

## Queries (`src/catalog/queries.ts`)

No derived queries in Slice 04.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `user-me [--text[=true\|false]]` | domain | Calls `GET /me`, validates via `parseUserProfile`, and prints JSON or `--text`. |
| `user-top <artists\|tracks> [--time-range <range>] [--limit <1-50>] [--offset <n>] [--text[=true\|false]]` | domain | Validates `type`, normalizes `--time-range`, validates pagination, calls `GET /me/top/{type}`, and prints JSON or `--text`. |
| `track-features <target> [--text[=true\|false]]` | domain | Resolves `<target>` (`track` URI/URL/ID/query), calls `GET /audio-features/{id}` (`403`/`404` → `DEPRECATED`), validates via `parseAudioFeatures`, and prints JSON or `--text`. |
| `track-recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>] [--text[=true\|false]]` | domain | Validates seeds and `--limit`, calls `GET /recommendations` (`403`/`404` → `DEPRECATED`), validates via `parseRecommendations`, and prints JSON or `--text`. |

## Placeholders

None — all Slice 04 rules (`D1`, `D3`, `D5`, `D7`, `D13`, `D41`, `D42`, `D44`, `D45`) are decided.

## Tests

- `src/catalog/catalog.test.ts`: pure unit tests for `validateTopInput`, `validateRecommendationsInput`, `parseUserProfile`, `parseTopItems`, `parseAudioFeatures`, `parseRecommendations`, and JSON/`--text` formatters.
- `scenarios/catalog-library/04-user-and-deprecated.txt`: end-to-end harness acceptance scenario replayed by `bun run harness run scenarios` and `bun test`.
