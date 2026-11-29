# Runbook: Playback

How a person, or an agent, walks the journey by hand: what needs eyes, a browser, a real sandbox or a judgment
call. Everything that can be scripted is a scenario, listed below; the [acceptance criteria](acceptance-criteria.md)
each step shows are in brackets.

## Before you start

```bash
bun install
bun run harness        # interactive; type help
```

Every external system is mocked in memory and starts from its fixtures; `reset` starts again.

## Scenarios

| Scenario | Shows |
|---|---|
| `scenarios/playback/01-playback-inspect.txt` | `player-state`, `now`, `devices`, `queue`, and `recent` across active track, paused, episode, ad, idle (`204`), empty states, `additional_types=track,episode`, strict `recent` flags, malformed payload rejection, and JSON/`--text` parity [PB-1, PB-2, PB-3, PB-4, PB-12] |
| `scenarios/playback/02-transport-and-transfer.txt` | `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, and `transfer` (`--play=true\|false`), strict client-side numeric/enum validation, and `NO_ACTIVE_DEVICE` / `PREMIUM_REQUIRED` error mapping [PB-8, PB-9, PB-10, PB-12] |
| `scenarios/playback/03-play-and-queue-add.txt` | Unified `Entity Reference` parsing, `play` resume/routing/`--type`/search-then-act, `queue add` track & episode support, consistent best-effort enrichment, and fail-fast validation [PB-5, PB-6, PB-7, PB-11] |

```bash
bun run harness run scenarios/playback
```

## By hand

### 1. Real Spotify Connect playback & device checks (after Slice 04 CLI wiring)

1. Open Spotify on desktop or mobile, play a track, then a podcast episode, then pause playback, and run:
   - `spotify player state` and `spotify player state --text`
   - `spotify now` and `spotify now --text`
   - Verify playing/paused state, track artists/album or episode show name, progress/duration, and device info match the live Spotify app. [PB-1]
2. Run `spotify devices --text`, `spotify queue --text`, and `spotify recent --limit 5 --text`.
   - Verify active device, queued items (including any queued episode), and `played_at` timestamps render cleanly. [PB-2, PB-3, PB-4]
3. Close all Spotify clients (no active device) and run `spotify play`.
   - Verify exit code `3` and `ErrorCode.NO_ACTIVE_DEVICE`. [PB-12]
