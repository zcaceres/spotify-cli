# Slice 01: Playback Inspect

Part of the [Playback plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Tracer bullet for the Playback journey.

Covers [acceptance criteria](../../acceptance-criteria.md) PB-1, PB-2, PB-3, PB-4, and PB-12 (malformed playback payloads).

## Goal

Establish the `src/playback/` bounded context and harness commands for inspecting live playback, devices, queue, and
play history: `player-state`, `now`, `devices`, `queue`, and `recent`. Prove full JSON and `--text` field parity across
active tracks (playing and paused), podcast episodes, advertisements, idle (`204`) playback, empty collections, strict
client-side validation of `recent` query flags, and clean Zod edge rejection of malformed Spotify payloads — always
requesting `additional_types=track,episode` on playback state endpoints.

**Done when:** the tests below pass, and `scenarios/playback/01-playback-inspect.txt` replays cleanly
(`bun run harness run scenarios/playback/01-playback-inspect.txt`).

## Scope

**In:**
- `src/playback/` bounded context (`nouns.ts`, `verbs.ts`, `ports.ts`, `format.ts`, `playback.test.ts`).
- `src/integrations/spotify-api/mock.ts`: add playback inspect fixtures & handlers (`GET /me/player`,
  `GET /me/player/currently-playing`, `GET /me/player/devices`, `GET /me/player/queue`,
  `GET /me/player/recently-played`), scriptable state setters, and `lastQuery()` tracking.
- Harness domain commands (`cli/commands/playback.ts`): `player-state`, `now`, `devices`, `queue`, `recent`.
- Harness world commands (`cli/commands/spotify.ts`): `spotify playback <track|paused|episode|ad|idle|malformed>`,
  `spotify devices <default|empty>`, `spotify queue <default|episode|empty>`, `spotify recent <default|empty>`,
  `spotify last-query`.

**Out:**
- Transport & device transfer (`pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `transfer`) and
  `NO_ACTIVE_DEVICE` / `PREMIUM_REQUIRED` error mapping (Slice 02).
- Entity Reference parsing, search-then-act, `play`, and `queue add` (Slice 03).
- Production CLI wiring into `src/commands/player.ts`, `src/commands/index.ts`, `src/formatters.ts`, `src/parse.ts`,
  and `src/api/player.ts` (Slice 04).

## Vocabulary

The Terminology this slice uses.

- **Track**, **Episode**, **Playable Item**, **Playback Context**, **Device**, **Playback State**, **Currently Playing**,
  **Queue**, **Play History**, **get state**, **get now**, **list devices**, **list queue**, **get recent**

## What it reads and writes

| Payload | Shape |
|---|---|
| `Device` | `{ readonly id: string \| null; readonly name: string; readonly type: string; readonly is_active: boolean; readonly is_restricted: boolean; readonly volume_percent: number \| null }` |
| `Track` | `{ readonly type: "track"; readonly id: string; readonly uri: string; readonly name: string; readonly artists: readonly string[]; readonly album: string; readonly duration_ms: number }` |
| `Episode` | `{ readonly type: "episode"; readonly id: string; readonly uri: string; readonly name: string; readonly show: string; readonly duration_ms: number }` |
| `PlayableItem` | `Track \| Episode` |
| `PlaybackContext` | `{ readonly type: string; readonly uri: string }` |
| `PlaybackState` | `{ readonly status: "not_playing" } \| { readonly status: "playing" \| "paused"; readonly is_playing: boolean; readonly currently_playing_type: "track" \| "episode" \| "ad" \| "unknown"; readonly progress_ms: number \| null; readonly item: PlayableItem \| null; readonly device: Device; readonly shuffle_state: boolean; readonly repeat_state: "off" \| "track" \| "context"; readonly context?: PlaybackContext }` |
| `CurrentlyPlaying` | `{ readonly status: "not_playing" } \| { readonly status: "playing" \| "paused"; readonly is_playing: boolean; readonly currently_playing_type: "track" \| "episode" \| "ad" \| "unknown"; readonly progress_ms: number \| null; readonly item: PlayableItem \| null; readonly context?: PlaybackContext }` |
| `Queue` | `{ readonly currently_playing: PlayableItem \| null; readonly queue: readonly PlayableItem[] }` |
| `PlayHistoryEntry` | `{ readonly played_at: string; readonly track: Track }` |
| `PlayHistory` | `{ readonly items: readonly PlayHistoryEntry[] }` |
| `RecentQuery` | `{ readonly limit?: number; readonly after?: number; readonly before?: number }` |
| `PlaybackError` | `{ readonly exitCode: 1 \| 3; readonly code: "INVALID_ARGUMENT" \| "API_ERROR"; readonly message: string }` |

## Verbs (`src/playback/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validateRecentQuery(input)` | Parses optional `limit`, `after`, `before` as strict base-10 integers (`/^-?\d+$/`); requires `1 <= limit <= 50`, `after >= 0`, `before >= 0`; rejects combining `after` and `before` (D13, D30, I7). | `INVALID_ARGUMENT`: `--limit must be an integer between 1 and 50` / `--after must be a non-negative integer` / `--before must be a non-negative integer` / `Cannot specify both --after and --before` |
| `parsePlaybackState(raw)` | Converts `undefined` (`204` empty) to `{ status: "not_playing" }`; validates active JSON with Zod supporting `track`, `episode`, `ad` (`item: null`), and `unknown` without crashing (D2, D5, D28, I2). | `API_ERROR`: `Invalid playback state response from Spotify` |
| `parseCurrentlyPlaying(raw)` | Converts `undefined` (`204` empty) to `{ status: "not_playing" }`; validates active JSON with Zod supporting `track`, `episode`, `ad`, and `unknown` (D2, D5, D28, I2). | `API_ERROR`: `Invalid currently playing response from Spotify` |
| `parseDevices(raw)` | Validates `GET /me/player/devices` JSON into `readonly Device[]` (D5, I2). | `API_ERROR`: `Invalid devices response from Spotify` |
| `parseQueue(raw)` | Validates `GET /me/player/queue` JSON supporting `track` and `episode` items plus nullable `currently_playing` (D2, D5, I2). | `API_ERROR`: `Invalid queue response from Spotify` |
| `parsePlayHistory(raw)` | Validates `GET /me/player/recently-played` JSON into `PlayHistory` preserving `played_at` (D5, I2). | `API_ERROR`: `Invalid play history response from Spotify` |

## Queries (`src/playback/queries.ts`)

No derived queries in Slice 01 (all inspection functions validate external input or external Spotify JSON and may be
refused with `Result`, so they live in `src/playback/verbs.ts`).

## Harness

| Command | Kind | What it does |
|---|---|---|
| `player-state [--text[=true\|false]]` | domain | Fetches `GET /me/player?additional_types=track,episode`, validates via `parsePlaybackState`, and prints JSON or `--text` via `formatPlaybackState`. |
| `now [--text[=true\|false]]` | domain | Fetches `GET /me/player/currently-playing?additional_types=track,episode`, validates via `parseCurrentlyPlaying`, and prints JSON or `--text` via `formatCurrentlyPlaying`. |
| `devices [--text[=true\|false]]` | domain | Fetches `GET /me/player/devices`, validates via `parseDevices`, and prints JSON or `--text` via `formatDevices`. |
| `queue [--text[=true\|false]]` | domain | Fetches `GET /me/player/queue`, validates via `parseQueue`, and prints JSON or `--text` via `formatQueue`. |
| `recent [--limit <n>] [--after <ms>] [--before <ms>] [--text[=true\|false]]` | domain | Validates flags via `validateRecentQuery`, fetches `GET /me/player/recently-played` with query params, validates via `parsePlayHistory`, and prints JSON or `--text` via `formatPlayHistory`. |
| `spotify playback <track\|paused\|episode\|ad\|idle\|malformed>` | world | Sets the mocked Spotify playback state fixture. |
| `spotify devices <default\|empty>` | world | Sets the mocked Spotify devices fixture. |
| `spotify queue <default\|episode\|empty>` | world | Sets the mocked Spotify queue fixture. |
| `spotify recent <default\|empty>` | world | Sets the mocked Spotify play history fixture. |
| `spotify last-query` | world | Prints the last `METHOD <path>` (with query string) received by the Spotify API mock. |

## Placeholders

None — all Playback inspect rules are decided (`D1`, `D2`, `D5`, `D26`, `D28`, `D30`, `D31`).

## Tests

- **Example tests** (`src/playback/playback.test.ts`): pure given/when/then unit tests for `validateRecentQuery` (valid bounds, floats, trailing garbage, `< 1` / `> 50`, negative cursors, `--after` + `--before` conflict), `parsePlaybackState` (`204`, playing track, paused track, episode, ad, malformed), `parseCurrentlyPlaying`, `parseDevices`, `parseQueue` (tracks, episodes, empty), `parsePlayHistory`, and JSON/`--text` parity in `format.ts`.
- **Scenario:** `scenarios/playback/01-playback-inspect.txt`.
