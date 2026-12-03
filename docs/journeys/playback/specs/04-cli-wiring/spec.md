# Slice 04: Production CLI Wiring

Part of the [Playback plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [Slice 03](../03-play-and-queue-add/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) PB-1 through PB-12 in the real `spotify` CLI binary.

## Goal

Wire the production `spotify` CLI binary (`src/cli.ts`, `src/commands/index.ts`, `src/commands/player.ts`,
`src/formatters.ts`, `src/errors.ts`, `src/api/client.ts`, `src/api/player.ts`, `src/identify.ts`, `src/parse.ts`) onto
the verified `src/playback/` domain core and `src/shared/entity.ts` via a real Spotify Web API playback adapter —
exposing every playback command under both canonical `player <subcommand>` and top-level shortcuts (`D24`), surfacing
`NO_ACTIVE_DEVICE` and `PREMIUM_REQUIRED` (`D29`), enforcing strict client-side validation (`D30`, `I7`), and ensuring
full JSON and `--text` field parity (`D1`, `D26`, `D27`, `D28`, `I1`, `I2`, `I3`, `I8`).

**Done when:** all unit, adapter, command, and CLI tests pass (`bun run lint`, `bun run typecheck`, `bun test`,
`bun run harness run scenarios`), and the [runbook](../../runbook.md) by-hand checklist is ready for live Spotify smoke
verification.

## Scope

**In:**
- **Real Spotify playback adapter** (`src/integrations/spotify-api/real-playback.ts` + `real-playback.test.ts`):
  - Implements all 17 `src/playback/ports.ts` functions (`getPlaybackState`, `getCurrentlyPlaying`, `getDevices`,
    `getQueue`, `getRecentlyPlayed`, `pausePlayback`, `skipToNext`, `skipToPrevious`, `seekToPosition`, `setVolume`,
    `setShuffle`, `setRepeat`, `transferPlayback`, `startPlayback`, `addToQueue`, `searchTopItem`,
    `lookupItemSummary`) over `FetchFn` (`spotifyFetch` by default, injectable for tests).
  - Always passes `additional_types=track,episode` on `GET /me/player` and `GET /me/player/currently-playing` (`D26`).
  - Translates Spotify `404 NO_ACTIVE_DEVICE` / `403 PREMIUM_REQUIRED` errors via `classifyPlaybackError` (`D29`).
- **Production CLI & error plumbing:**
  - `src/errors.ts`: add `ErrorCode.NO_ACTIVE_DEVICE` and `ErrorCode.PREMIUM_REQUIRED` (`ExitCode.API`, 3; `D29`).
  - `src/api/client.ts`: preserve Spotify's `{ error: { message, reason } }` details on non-2xx responses (mapping
    `404` + `reason: "NO_ACTIVE_DEVICE"` → `ErrorCode.NO_ACTIVE_DEVICE` and `403` + `reason: "PREMIUM_REQUIRED"` →
    `ErrorCode.PREMIUM_REQUIRED` per `D29`).
  - `src/cli.ts`: extend `parseArgs` to match 3-word subcommands (`player queue add`) before 2-word subcommands
    (`player state`, `queue add`), so all canonical `player <subcommand>` commands resolve cleanly (`D24`).
  - `src/parse.ts`: tighten `parseIntFlag` to strict base-10 integer validation (`/^-?\d+$/`, rejecting floats like
    `"3.14"` and trailing garbage like `"2abc"` per `D13`, `D30`, `I7`).
  - `src/identify.ts`: delegate to `parseEntityReference` (`src/shared/entity.ts`) so share URLs and legacy playlist
    URIs work consistently across the CLI (`D7`, `I3`).
  - `src/api/player.ts`: pass `additional_types: "track,episode"` in `getPlaybackState` and `getCurrentlyPlaying` (`D26`).
  - `src/commands/player.ts`: add `createPlaybackCommands(deps)` backed by `src/playback/` verbs & ports (including new
    `playerStateCommand`), exporting bound default handlers (`playerStateCommand`, `nowCommand`, `playCommand`,
    `pauseCommand`, `nextCommand`, `prevCommand`, `seekCommand`, `volumeCommand`, `shuffleCommand`, `repeatCommand`,
    `queueCommand`, `queueAddCommand`, `devicesCommand`, `transferCommand`, `recentCommand`) with zero business-rule
    duplication and injectable deps for tests (zero `mock.module()`).
  - `src/commands/index.ts`: register `player state` and every canonical `player <subcommand>` alias (`player now`,
    `player play`, `player pause`, `player next`, `player prev`, `player seek`, `player volume`, `player shuffle`,
    `player repeat`, `player queue`, `player queue add`, `player devices`, `player transfer`, `player recent`) alongside
    the top-level playback shortcuts (`D24`).
  - `src/formatters.ts`: delegate playback text formatters (`formatPlaybackState`, `formatNow`, `formatDevices`,
    `formatQueue`, `formatRecent`, `formatPlay`, `formatPause`, `formatNext`, `formatPrev`, `formatSeek`,
    `formatVolume`, `formatShuffle`, `formatRepeat`, `formatTransfer`, `formatQueueAdd`) to `src/playback/format.ts`
    for full JSON/`--text` parity (`D1`, `D27`, `D28`, `I1`).
  - Docs: update `docs/commands.md` and `docs/.vitepress/config.ts` / `docs/_api-index.md` for `player state`,
    `player <subcommand>`, `--type`, `NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`, and `src/playback/` modules (`D14`).

**Out:**
- Catalog, playlists, library, and cache journeys (separate journeys in `docs/journeys/`).
- Persistent disk LRU metadata cache — owned by and shipped in the `cache` journey (`D8`, `D47`, `I4`).

## Vocabulary

Uses all Playback Terminology from `REQUIREMENTS.md` (`Track`, `Album`, `Artist`, `Playlist`, `Show / Episode`,
`Device`, `Playback State`, `Currently Playing`, `Playable Item`, `Playback Context`, `Queue`, `Play History`,
`Entity Reference`, `Resolved Match`, `Item Summary`, `play`, `pause`, `skip next`, `skip prev`, `seek`, `set volume`,
`set shuffle`, `set repeat`, `transfer`, `get state`, `get now`, `list devices`, `get recent`, `list queue`,
`add to queue`, `classify playback error`) (`D31`).

## What it reads and writes

Calls Spotify Web API endpoints via `spotifyFetch` (reusing `src/auth/` + `src/http/` for token refresh, 15s timeout,
and `429`-only retry):
- Read: `GET /me/player?additional_types=track,episode`, `GET /me/player/currently-playing?additional_types=track,episode`,
  `GET /me/player/devices`, `GET /me/player/queue`, `GET /me/player/recently-played`, `GET /search`, and single-item
  metadata lookup (`GET /tracks/{id}`, `/episodes/{id}`, `/albums/{id}`, `/artists/{id}`, `/playlists/{id}`, `/shows/{id}`)
  for best-effort enrichment.
- Write: `PUT /me/player/play`, `PUT /me/player/pause`, `POST /me/player/next`, `POST /me/player/previous`,
  `PUT /me/player/seek`, `PUT /me/player/volume`, `PUT /me/player/shuffle`, `PUT /me/player/repeat`,
  `PUT /me/player`, `POST /me/player/queue`.

## Verbs & Queries

Reuses all verified domain functions from `src/playback/` (`validateRecentQuery`, `parsePlaybackState`,
`parseCurrentlyPlaying`, `parseDevices`, `parseQueue`, `parsePlayHistory`, `validateSeek`, `validateVolume`,
`validateShuffle`, `validateRepeat`, `validateTransfer`, `classifyPlaybackError`, `validatePlayInput`,
`buildPlayRequest`, `validateQueueAddInput`) and `src/shared/entity.ts` (`parseEntityReference`) without duplicating
rules.

## Harness

All 12 Playback criteria (`PB-1`–`PB-12`) are already covered by `scenarios/playback/01-playback-inspect.txt` through
`scenarios/playback/03-play-and-queue-add.txt`. No new harness commands are needed in this slice.

## Placeholders

*(None.)*

## Tests

- **Real adapter tests** (`src/integrations/spotify-api/real-playback.test.ts`): injectable `FetchFn` tests verifying
  `additional_types=track,episode`, `204` idle, `NO_ACTIVE_DEVICE` & `PREMIUM_REQUIRED` error classification,
  `startPlayback` body/query shapes, `addToQueue`, `searchTopItem`, and `lookupItemSummary`.
- **Updated command, parser, formatter, and client tests:**
  - `src/commands/player.test.ts`: rewritten with `createPlaybackCommands(deps)` (zero `mock.module()`), covering
    `playerStateCommand`, `now`, `play` (resume, URI/URL/ID/context/search-then-act/enrichment), `pause`, `next`,
    `prev`, `seek`, `volume`, `shuffle`, `repeat`, `queue`, `queue add` (track & episode + enrichment + incompatible
    type rejection), `devices`, `transfer` (`--play=true|false`), `recent`, and `NO_ACTIVE_DEVICE`/`PREMIUM_REQUIRED`.
  - `src/cli.test.ts`: 3-word command resolution (`player queue add`) and canonical `player <subcommand>` aliases.
  - `src/test/parse.test.ts` & `src/identify.test.ts`: strict integer parsing (`"3.14"`, `"2abc"` rejected) and share URL /
    legacy playlist URI parsing.
  - `src/formatters.test.ts` & `src/test/client.test.ts`: full playback `--text` parity and `NO_ACTIVE_DEVICE` /
    `PREMIUM_REQUIRED` client error mapping.
- **Manual smoke:** [docs/journeys/playback/runbook.md](../../runbook.md) by-hand checklist.
