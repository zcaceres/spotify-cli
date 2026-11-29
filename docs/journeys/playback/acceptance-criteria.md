# Playback: Acceptance Criteria

A **Human Listener** or **Agent / Script** with an active **Auth Session** inspects active **Playback State**,
**Currently Playing**, available **Devices**, the **Queue**, and **Play History**, starts or resumes playback across
tracks, episodes, and containers, controls transport and device transfer, and appends tracks or episodes to the queue.
Built so far as the harness and CLI ([plan](plan.md)).

Rules that hold whichever journey is involved, and the decisions (D#), questions (U#) and invariants (I#) cited here,
are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md). These criteria say what Human Listeners and Agents / Scripts can
do and see; they cite rules rather than restate them. Each slice's [spec](specs/) names the criteria it covers.

Each criterion is one or more Gherkin scenarios tagged with its id (`@PB-1`) and the decisions, questions and
invariants it cites. Scenarios that share an id make up one criterion.

## Steps

1. **Inspect Playback, Devices, Queue & History (`player state`, `now`, `devices`, `queue`, `recent`).** The actor inspects active playback (including idle, paused, episode, and ad states), devices, queue, and play history.
2. **Start or Resume Playback (`play`).** The actor resumes playback or starts a track, episode, or container resolved from a URI, share URL, bare ID, or search query.
3. **Control Transport & Transfer Devices (`pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `transfer`).** The actor controls playback transport/settings and transfers playback between devices with strict client-side validation.
4. **Queue Items (`queue add`).** The actor appends a track or episode to the playback queue with consistent enrichment and `searched` reporting.
5. **Surface Playback Errors.** The actor receives deterministic typed error codes when devices are missing/restricted, Spotify payloads are malformed, or arguments are invalid.

## 1. Inspect Playback, Devices, Queue & History (`player state`, `now`, `devices`, `queue`, `recent`)

```gherkin
@PB-1 @D1 @D2 @D3 @D24 @D26 @D28 @D31 @I1 @I2
Scenario: Active track playback (playing or paused) in player state and now
  Given Spotify playback is active with a track (playing or paused)
  When the actor runs player state or now (or player now) in JSON or --text mode
  Then the Spotify API is queried with additional_types=track,episode (D26)
  And stdout reports playing/paused status, item type, track metadata, and progress/duration with full JSON and --text parity (D1, D28, I1)
  And player state also includes device details, shuffle_state, and repeat_state (D28)

@PB-1 @D1 @D2 @D26 @D28 @I1 @I2
Scenario: Podcast episode and advertisement playback do not crash
  Given Spotify playback is playing a podcast episode or an advertisement (item null)
  When the actor runs player state or now in JSON or --text mode
  Then stdout renders the episode title and show name, or advertisement status, cleanly in both JSON and --text without crashing (D2, D28, I1, I2)

@PB-1 @D1 @D28 @I1
Scenario: Idle playback (HTTP 204) exits 0 with not_playing
  Given Spotify returns HTTP 204 No Content for playback state or currently playing
  When the actor runs player state or now in JSON or --text mode
  Then the command exits 0 and reports status "not_playing" in JSON and "Not playing" in --text (D28, I1)
```

```gherkin
@PB-2 @D1 @D6 @D24 @I1 @I2
Scenario: List available devices with full field parity
  Given Spotify returns available playback devices (including active, restricted, and null-volume devices)
  When the actor runs devices (or player devices) in JSON or --text mode
  Then stdout reports each device's id, name, type, volume_percent, active state, and restricted state in both JSON and --text (D1, I1)

@PB-2 @D1 @I1
Scenario: Empty device list renders cleanly
  Given Spotify returns no devices
  When the actor runs devices in JSON or --text mode
  Then stdout reports an empty devices array in JSON and "No devices" in --text (I1)
```

```gherkin
@PB-3 @D1 @D2 @D6 @D24 @D31 @I1 @I2
Scenario: Inspect playback queue containing tracks, episodes, or empty queue
  Given Spotify returns a playback queue containing tracks and episodes (or an empty queue with or without currently_playing)
  When the actor runs queue (or player queue) in JSON or --text mode
  Then stdout renders currently_playing and every queued track or episode with full JSON and --text parity without crashing (D2, I1, I2)
```

```gherkin
@PB-4 @D1 @D6 @D13 @D24 @D30 @I1 @I7
Scenario: List play history with cursor flags and full parity
  Given Spotify has play history entries
  When the actor runs recent (or player recent) with optional --limit (1..50) and --after or --before
  Then stdout reports each played track and its played_at timestamp in both JSON and --text (D1, I1)

@PB-4 @D13 @D30 @I7
Scenario: Invalid recent flags fail fast client-side
  Given the actor passes --limit outside 1..50, a non-integer numeric flag, or both --after and --before
  When the actor runs recent
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D30, I7)
```

## 2. Start or Resume Playback (`play`)

```gherkin
@PB-5 @D1 @D6 @D24 @D27 @D30 @I1 @I7
Scenario: Bare play resumes playback with optional device and position
  Given an active playback device exists
  When the actor runs play (or player play) with no target and optional --device and --position
  Then Spotify resumes playback and stdout reports status "playing" in JSON and --text (D24, D27, I1)

@PB-5 @D13 @D30 @I7
Scenario: Bare play with --offset fails client-side
  Given no target URI or context is provided
  When the actor runs play --offset 2
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D30, I7)
```

```gherkin
@PB-6 @D1 @D7 @D10 @D12 @D24 @D25 @D27 @I1 @I3 @I8
Scenario: play resolves URIs, share URLs, bare IDs, and search queries with context auto-routing and enrichment
  Given the actor supplies a track or episode URI/URL, a bare 22-char ID, a container URI/URL (album, playlist, artist, show, or legacy user playlist URI), or a search query with optional --type
  When the actor runs play (or player play)
  Then track and episode targets route to Spotify uris while album, playlist, artist, and show targets route to context_uri (D25)
  And stdout reports status "playing", the target uri, enriched items (best-effort), and searched when a query was resolved, in both JSON and --text (D10, D12, D27, I1, I8)
```

```gherkin
@PB-7 @D7 @D13 @D25 @D30 @I3 @I7
Scenario: play rejects malformed inputs, conflicting flags, invalid types, and 0-match queries
  Given the actor combines --uri/positional with --context, passes a malformed URI/URL, passes an invalid --type, passes a negative/non-integer --offset or --position, or searches a query with 0 matches
  When the actor runs play
  Then invalid arguments fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before playback is called (D7, D25, D30, I3, I7)
  And a 0-match search query fails with ExitCode.API (3) and ErrorCode.NOT_FOUND without calling startPlayback (D7, I3)
```

## 3. Control Transport & Transfer Devices (`pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `transfer`)

```gherkin
@PB-8 @D1 @D6 @D24 @I1
Scenario: Transport and playback setting commands work via shortcuts and player group
  Given an active playback device exists
  When the actor runs pause, next, prev, seek <ms>, volume <0-100>, shuffle <on|off>, or repeat <off|track|context> (directly or under player <subcommand>) with optional --device
  Then Spotify applies the change and stdout emits the structured result in both JSON and --text with full parity (D1, D24, I1)
```

```gherkin
@PB-9 @D1 @D6 @D13 @D24 @D30 @I1 @I7
Scenario: Transfer playback honors --play=true|false accurately
  Given a target device ID exists
  When the actor runs transfer <device_id> (or player transfer) with bare --play, --play=true, --play=false, or no --play flag
  Then Spotify receives play=true for --play / --play=true, play=false for --play=false, and undefined when omitted (D13, D30, I7)
  And missing device_id or invalid --play=<value> fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D30, I7)
```

```gherkin
@PB-10 @D13 @D30 @I7
Scenario: Strict client-side validation rejects malformed transport arguments
  Given the actor passes a float, trailing garbage, or out-of-bounds value to seek (< 0), volume (< 0 or > 100), shuffle (not on|off), or repeat (not off|track|context)
  When the actor runs the transport command
  Then it fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D13, D30, I7)
```

## 4. Queue Items (`queue add`)

```gherkin
@PB-11 @D1 @D7 @D10 @D12 @D24 @D26 @D27 @I1 @I3 @I8
Scenario: queue add accepts tracks and episodes across all input forms with consistent enrichment
  Given the actor supplies a track or episode URI, share URL, bare 22-char track ID, or search query with optional --type track|episode
  When the actor runs queue add (or player queue add) with optional --device
  Then Spotify appends the item URI to the queue and stdout reports status "added_to_queue", uri, enriched items (best-effort), and searched when a query was resolved, in both JSON and --text (D12, D26, D27, I1, I8)

@PB-11 @D7 @D26 @I3
Scenario: queue add rejects malformed URIs, incompatible types, and 0-match queries
  Given the actor passes a malformed URI/URL, an incompatible type (album, playlist, artist, show, audiobook), or a query with 0 matches
  When the actor runs queue add
  Then malformed or incompatible inputs fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D7, D26, I3)
  And a 0-match search query fails with ExitCode.API (3) and ErrorCode.NOT_FOUND without calling addToQueue (D7, I3)
```

## 5. Surface Playback Errors

```gherkin
@PB-12 @D2 @D5 @D9 @D13 @D29 @D31 @I2
Scenario: Spotify NO_ACTIVE_DEVICE and PREMIUM_REQUIRED map to dedicated ErrorCodes
  Given Spotify returns HTTP 404 with reason "NO_ACTIVE_DEVICE" or HTTP 403 with reason "PREMIUM_REQUIRED"
  When the actor runs a playback command
  Then the command fails with ExitCode.API (3) and ErrorCode.NO_ACTIVE_DEVICE or ErrorCode.PREMIUM_REQUIRED respectively (D29)
  And other 404 and 403 responses continue mapping to NOT_FOUND and FORBIDDEN (D29)

@PB-12 @D2 @D5 @I2
Scenario: Malformed Spotify playback payloads fail cleanly at the integration edge
  Given Spotify returns a 200 playback response that violates the Zod schema
  When the actor runs a playback inspection command
  Then the command fails cleanly with ExitCode.API (3) and ErrorCode.API_ERROR instead of throwing an unhandled runtime crash (D5, I2)
```
