# Playback: Plan

How the journey is built, slice by slice. What it must do is in its [acceptance criteria](acceptance-criteria.md);
decisions (D#) and questions (U#) are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md).

## Sources

The designs, flows, tickets and documents behind this journey, from its design session.

- [REQUIREMENTS.md](../../../REQUIREMENTS.md): D1–D3, D5–D7, D9–D10, D12–D13, D24–D31, and I1–I3, I7–I8.
- Legacy playback implementation: `src/commands/player.ts`, `src/api/player.ts`, `src/schemas/player.ts`, `src/identify.ts`, `src/resolve.ts`, `src/parse.ts`, `src/formatters.ts`, `src/commands/index.ts`, `fixtures/{now,devices,queue,recent}.json`.
- [Spotify Web API Player Reference](https://developer.spotify.com/documentation/web-api/reference/get-information-about-the-users-current-playback): `/me/player`, `/me/player/currently-playing`, `/me/player/devices`, `/me/player/queue`, `/me/player/recently-played`, transport & transfer endpoints, `additional_types=track,episode`, and `NO_ACTIVE_DEVICE` / `PREMIUM_REQUIRED` error reasons.

## Shape

A Human Listener or Agent / Script with an active Auth Session inspects active Playback State (`player state`),
Currently Playing (`now`), available Devices (`devices`), Queue (`queue`), and Play History (`recent`) — handling idle
(`204`), paused, track, episode, and advertisement states cleanly with full JSON and `--text` parity. The actor controls
transport (`pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`) and transfers playback between devices
(`transfer`), starts or resumes playback (`play`) from URIs, share URLs, bare IDs, containers, or search queries, and
queues tracks or episodes (`queue add`) with consistent best-effort enrichment. Invalid arguments and
malformed/incompatible URIs fail fast client-side (`ExitCode.ARGS`), zero-match searches fail fast (`NOT_FOUND`), and
Spotify `NO_ACTIVE_DEVICE` / `PREMIUM_REQUIRED` errors surface as dedicated typed error codes (`ExitCode.API`).

## Contexts, verbs and queries

Where this journey lives in the code. Each noun is a type in the context's `nouns.ts`. Each verb is a function in its
`verbs.ts`, and each derived noun a function in its `queries.ts`, each with a harness command of the same name.

| Context | Nouns | Verbs | Queries | Harness commands |
|---|---|---|---|---|
| `src/playback/` | `Device`, `Track`, `Episode`, `PlayableItem`, `PlaybackContext`, `PlaybackState`, `CurrentlyPlaying`, `Queue`, `PlayHistoryEntry`, `PlayHistory`, `RecentQuery`, `PlaybackError`, `SeekRequest`, `VolumeRequest`, `ShuffleRequest`, `RepeatRequest`, `TransferRequest`, `TransportResult`, `PlayRequest`, `PlayResult`, `QueueAddRequest`, `QueueAddResult` | `validateRecentQuery`, `parsePlaybackState`, `parseCurrentlyPlaying`, `parseDevices`, `parseQueue`, `parsePlayHistory`, `validateSeek`, `validateVolume`, `validateShuffle`, `validateRepeat`, `validateTransfer`, `classifyPlaybackError`, `validatePlayInput`, `buildPlayRequest`, `validateQueueAddInput` | *(none)* | `player-state`, `now`, `devices`, `queue`, `recent`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `transfer`, `play`, `queue-add` |
| `src/shared/` | `EntityType`, `EntityReference`, `ItemSummary`, `ResolvedMatch` | `parseEntityReference` | — | *(exercised via `play`, `queue-add`)* |

## External systems

Every system outside ours is mocked in `src/integrations/<system>/`; world commands make it do what the journey needs.

| System | What we need from it | World commands |
|---|---|---|
| `spotify-api` | Player inspect endpoints (`GET /me/player`, `/me/player/currently-playing`, `/me/player/devices`, `/me/player/queue`, `/me/player/recently-played`), transport/transfer/play/queue-add endpoints, search & metadata lookup, `additional_types` query tracking, `204` idle, `NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`, malformed payloads | `spotify playback <track\|paused\|episode\|ad\|idle\|malformed>`, `spotify devices <default\|empty>`, `spotify queue <default\|episode\|empty>`, `spotify recent <default\|empty>`, `spotify last-query`, `spotify calls`, `spotify next-reason <status> <reason> [message...]`, `spotify search-empty`, `spotify lookup-fail` |

## Slices

Each slice is one capability, wired through every part of the system (harness commands, verbs, ports, mocks) with
a scenario that runs it. The first is the **tracer bullet**: the narrowest path a user would recognize, and nothing
else. Each later slice adds one capability, chosen from the criteria not yet met or from what running the journey
turned up. Each has a [spec](specs/) and a scenario in `scenarios/playback/`.

### Done

1. **01: Playback Inspect** *(tracer bullet)* — Inspect `player state`, `now`, `devices`, `queue`, and `recent` with `additional_types=track,episode`, idle (`204`), paused, episode, and ad handling, strict `recent` validation, malformed-payload edge errors, and JSON/`--text` parity. Covers PB-1, PB-2, PB-3, PB-4, PB-12 (malformed payload). ([spec](specs/01-playback-inspect/spec.md), `scenarios/playback/01-playback-inspect.txt`)
2. **02: Transport & Device Transfer** — `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, and `transfer` (`--play=true|false`) with strict client-side numeric/enum validation and `NO_ACTIVE_DEVICE` / `PREMIUM_REQUIRED` error mapping. Covers PB-8, PB-9, PB-10, PB-12 (`NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`). ([spec](specs/02-transport-and-transfer/spec.md), `scenarios/playback/02-transport-and-transfer.txt`)
3. **03: Entity Resolution, `play` & `queue add`** — Unified `Entity Reference` parser (URIs, share URLs, legacy user playlist URIs, bare IDs, queries), search-then-act, `play` context auto-routing & `--type`, `queue add` for tracks & episodes, and consistent best-effort enrichment. Covers PB-5, PB-6, PB-7, PB-11, D25, D26, D27. ([spec](specs/03-play-and-queue-add/spec.md), `scenarios/playback/03-play-and-queue-add.txt`)
4. **04: Production CLI Wiring** — Wired `src/integrations/spotify-api/real-playback.ts`, `src/commands/player.ts`, `src/commands/index.ts` (canonical `player <subcommand>` + top-level shortcuts per D24), `src/formatters.ts`, `src/cli.ts` (3-word subcommands), `src/parse.ts` (strict base-10 integers), `src/identify.ts`, `src/errors.ts`, `src/api/client.ts`, and `src/api/player.ts` onto `src/playback/` and `src/shared/entity.ts`. Covers PB-1 through PB-12, D24. ([spec](specs/04-cli-wiring/spec.md))

### Next

*(All planned Playback slices are complete.)*

## Deferred

- `--market <iso>` override flag on playback and search endpoints (`Not Yet in Scope`, D13).
- `--all` automatic multi-page pagination (`Not Yet in Scope`, D13).
- Persistent disk LRU cache (`~/.spotify-cli/cache.json` `<type>:<id>` key, 24h TTL, `0o600` writes, `--no-cache`, `cache clear`) — owned by the `cache` journey (D8, I4).
- Non-playback `show` / `episode` / `audiobook` catalog commands and playlist episode rules — owned by the `playlists` and `catalog-library` journeys (U5, remaining U6).
