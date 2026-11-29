# Slice 02: Transport & Device Transfer

Part of the [Playback plan](../../plan.md). Decisions referenced as D# / U# / I# are in
[`REQUIREMENTS.md`](../../../../../REQUIREMENTS.md). Builds on [Slice 01](../01-playback-inspect/spec.md).

Covers [acceptance criteria](../../acceptance-criteria.md) PB-8, PB-9, PB-10, and PB-12 (`NO_ACTIVE_DEVICE` and
`PREMIUM_REQUIRED` error mapping).

## Goal

Add pure transport and device-transfer validation, Spotify playback error classification (`NO_ACTIVE_DEVICE`,
`PREMIUM_REQUIRED`, `NOT_FOUND`, `FORBIDDEN`), and JSON/`--text` formatters to `src/playback/`, wired into the harness
as `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, and `transfer`. Prove strict client-side numeric,
enum, and `--play=true|false` flag validation before calling Spotify, exact outbound query/body recording, and
dedicated error codes when Spotify reports missing devices or Premium restrictions.

**Done when:** the tests below pass, and `scenarios/playback/02-transport-and-transfer.txt` replays cleanly
(`bun run harness run scenarios/playback/02-transport-and-transfer.txt`).

## Scope

**In:**
- `src/playback/nouns.ts`: extend `PlaybackErrorCode` with `"NO_ACTIVE_DEVICE" | "PREMIUM_REQUIRED" | "NOT_FOUND" | "FORBIDDEN"`; add `SeekRequest`, `VolumeRequest`, `ShuffleRequest`, `RepeatRequest`, `TransferRequest`, and `TransportResult`.
- `src/playback/verbs.ts`: pure verbs `validateSeek`, `validateVolume`, `validateShuffle`, `validateRepeat`, `validateTransfer`, and `classifyPlaybackError`.
- `src/playback/ports.ts`: `PausePlayback`, `SkipToNext`, `SkipToPrevious`, `SeekToPosition`, `SetVolume`, `SetShuffle`, `SetRepeat`, `TransferPlayback`.
- `src/playback/format.ts`: `formatTransportResult` (JSON and `--text` with full parity for optional `device_id` and `play`).
- `src/integrations/spotify-api/mock.ts`: implement transport & transfer ports, `queuePlaybackReason(status, reason, message?)`, and record outbound `METHOD <path>` + optional JSON body in `lastQuery()`.
- Harness commands (`cli/commands/playback.ts`, `cli/commands/spotify.ts`, `cli/commands/index.ts`): `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `transfer`, and world command `spotify next-reason <status> <reason> [message...]`.

**Out:**
- Unified `Entity Reference` parsing, search-then-act, `play`, and `queue add` (Slice 03).
- Production CLI wiring (`src/commands/player.ts`, `src/commands/index.ts`, `src/errors.ts`, `src/api/client.ts`, `src/parse.ts`) (Slice 04).

## Vocabulary

The Terminology this slice uses.

- **Device**, **pause**, **skip next**, **skip prev**, **seek**, **set volume**, **set shuffle**, **set repeat**,
  **transfer**, **classify playback error**

## What it reads and writes

| Payload | Shape |
|---|---|
| `PlaybackErrorCode` | `"INVALID_ARGUMENT" \| "API_ERROR" \| "NO_ACTIVE_DEVICE" \| "PREMIUM_REQUIRED" \| "NOT_FOUND" \| "FORBIDDEN"` |
| `SeekRequest` | `{ readonly positionMs: number; readonly deviceId?: string }` |
| `VolumeRequest` | `{ readonly volumePercent: number; readonly deviceId?: string }` |
| `ShuffleRequest` | `{ readonly state: boolean; readonly deviceId?: string }` |
| `RepeatRequest` | `{ readonly state: RepeatState; readonly deviceId?: string }` |
| `TransferRequest` | `{ readonly deviceId: string; readonly play?: boolean }` |
| `TransportResult` | `{ readonly status: "paused" \| "skipped_next" \| "skipped_previous"; readonly device_id?: string } \| { readonly status: "seeked"; readonly position_ms: number; readonly device_id?: string } \| { readonly status: "volume_set"; readonly volume: number; readonly device_id?: string } \| { readonly status: "shuffle_set"; readonly shuffle: boolean; readonly device_id?: string } \| { readonly status: "repeat_set"; readonly repeat: RepeatState; readonly device_id?: string } \| { readonly status: "transferred"; readonly device_id: string; readonly play?: boolean }` |

## Verbs (`src/playback/verbs.ts`)

| Function | Rule | Error |
|---|---|---|
| `validateSeek(positionRaw, deviceId?)` | Requires non-empty strict base-10 integer `>= 0` (D13, D30, I7). | `INVALID_ARGUMENT`: `Usage: spotify seek <ms>` / `Seek position must be a non-negative integer` |
| `validateVolume(volumeRaw, deviceId?)` | Requires non-empty strict base-10 integer in `0..100` (D13, D30, I7). | `INVALID_ARGUMENT`: `Usage: spotify volume <0-100>` / `Volume must be an integer between 0 and 100` |
| `validateShuffle(stateRaw, deviceId?)` | Requires `"on"` or `"off"` (D13, D30). | `INVALID_ARGUMENT`: `Usage: spotify shuffle <on\|off>` |
| `validateRepeat(stateRaw, deviceId?)` | Requires `"off"`, `"track"`, or `"context"` (D13, D30). | `INVALID_ARGUMENT`: `Usage: spotify repeat <off\|track\|context>` |
| `validateTransfer(deviceId, playFlag?)` | Requires non-empty trimmed `deviceId`; `playFlag` omitted → no `play`, `""` or `"true"` → `play: true`, `"false"` → `play: false`, anything else rejected (D13, D30, I7). | `INVALID_ARGUMENT`: `Usage: spotify transfer <device_id>` / `Invalid value for --play: <value>` |
| `classifyPlaybackError(status, body, path)` | Parses optional `{ error: { message?, reason? } }` with Zod; maps `404` + `reason: "NO_ACTIVE_DEVICE"` → `NO_ACTIVE_DEVICE`, `403` + `reason: "PREMIUM_REQUIRED"` → `PREMIUM_REQUIRED`, other `404` → `NOT_FOUND`, other `403` → `FORBIDDEN`, other statuses → `API_ERROR` (all `exitCode: 3`, D9, D13, D29, D31). | *(returns `PlaybackError`)* |

## Queries (`src/playback/queries.ts`)

No derived queries in Slice 02.

## Harness

| Command | Kind | What it does |
|---|---|---|
| `pause [--device <id>] [--text[=true\|false]]` | domain | Calls `PausePlayback`, prints `formatTransportResult`. |
| `next [--device <id>] [--text[=true\|false]]` | domain | Calls `SkipToNext`, prints `formatTransportResult`. |
| `prev [--device <id>] [--text[=true\|false]]` | domain | Calls `SkipToPrevious`, prints `formatTransportResult`. |
| `seek <ms> [--device <id>] [--text[=true\|false]]` | domain | Validates via `validateSeek`, calls `SeekToPosition`, prints `formatTransportResult`. |
| `volume <0-100> [--device <id>] [--text[=true\|false]]` | domain | Validates via `validateVolume`, calls `SetVolume`, prints `formatTransportResult`. |
| `shuffle <on\|off> [--device <id>] [--text[=true\|false]]` | domain | Validates via `validateShuffle`, calls `SetShuffle`, prints `formatTransportResult`. |
| `repeat <off\|track\|context> [--device <id>] [--text[=true\|false]]` | domain | Validates via `validateRepeat`, calls `SetRepeat`, prints `formatTransportResult`. |
| `transfer <device_id> [--play[=true\|false]] [--text[=true\|false]]` | domain | Validates via `validateTransfer`, calls `TransferPlayback`, prints `formatTransportResult`. |
| `spotify next-reason <status> <reason> [message...]` | world | Queues a Spotify playback HTTP error with `{ error: { status, reason, message } }` for the next playback call (`NONE` omits `reason`). |

## Placeholders

None — all transport, transfer, validation, and error-mapping rules are decided (`D1`, `D13`, `D24`, `D29`, `D30`, `D31`).

## Tests

- **Example tests** (`src/playback/playback.test.ts`): pure given/when/then tests for `validateSeek`, `validateVolume`, `validateShuffle`, `validateRepeat`, `validateTransfer`, `classifyPlaybackError` (`NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`, generic `404`, generic `403`, `500`), and `formatTransportResult` JSON/`--text` parity.
- **Scenario:** `scenarios/playback/02-transport-and-transfer.txt`.
