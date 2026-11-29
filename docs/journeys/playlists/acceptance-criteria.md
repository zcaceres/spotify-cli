# Playlists: Acceptance Criteria

A **Human Listener** or **Agent / Script** with an active **Auth Session** inspects **Playlists** and **Playlist Items**
(including **Tracks**, **Episodes**, local tracks, and unavailable slots), creates and updates playlists, and adds,
removes, or replaces playlist items with `--uris-file` / stdin support, 100-URI chunking, and consistent enrichment.
Planned and built slice by slice ([plan](plan.md)).

Rules that hold whichever journey is involved, and the decisions (D#), questions (U#) and invariants (I#) cited here,
are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md). These criteria say what Human Listeners and Agents / Scripts can
do and see; they cite rules rather than restate them. Each slice's [spec](specs/) names the criteria it covers.

Each criterion is one or more Gherkin scenarios tagged with its id (`@PL-1`) and the decisions, questions and
invariants it cites. Scenarios that share an id make up one criterion.

## Steps

1. **Inspect Playlists & Items (`playlist`, `playlist list`, `playlist items`).** The actor inspects a playlist, lists their playlists, or lists a playlist's items across tracks, episodes, local tracks, and unavailable slots.
2. **Create & Update Playlists (`playlist create`, `playlist update`).** The actor creates a playlist or updates an existing playlist's metadata (without `playlist rename`).
3. **Add & Replace Playlist Items (`playlist add`, `playlist replace`).** The actor appends, inserts, replaces, or clears playlist items across positional inputs, `--uris-file`, and stdin `-` with 100-URI chunking and enrichment.
4. **Remove Playlist Items (`playlist remove`).** The actor removes playlist items by direct input, `--match`, or raw 1-based `--index` with 100-URI chunking and enrichment.
5. **Surface Playlist Errors.** The actor receives deterministic typed error codes when arguments, targets, files, or Spotify responses fail.

## 1. Inspect Playlists & Items (`playlist`, `playlist list`, `playlist items`)

```gherkin
@PL-1 @D1 @D2 @D5 @D6 @D7 @D10 @D33 @D34 @I1 @I2 @I3 @I8
Scenario: Get playlist details by URI, legacy user URI, share URL, bare ID, or search query
  Given a playlist exists in Spotify
  When the actor runs playlist <target> in JSON or --text mode using a playlist URI, legacy user playlist URI, share URL, 22-char bare ID, or search query
  Then the Spotify API is queried with additional_types=track,episode (D33)
  And stdout reports playlist id, uri, name, description, owner, public, collaborative, followers, total, snapshot_id, and searched when a query was resolved, with full JSON and --text parity (D1, D10, D34, I1, I8)

@PL-1 @D7 @D34 @I3
Scenario: Get playlist rejects malformed/non-playlist URIs and 0-match search queries
  Given the actor supplies a malformed URI/URL, a non-playlist URI (e.g. track), or a search query with 0 matches
  When the actor runs playlist <target>
  Then malformed or non-playlist inputs fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D7, D34, I3)
  And a 0-match search query fails with ExitCode.API (3) and ErrorCode.NOT_FOUND (D7, D34)
```

```gherkin
@PL-2 @D1 @D5 @D6 @D13 @D38 @I1 @I2 @I7
Scenario: List current user's playlists with pagination and full parity
  Given Spotify has playlists for the current user (or none)
  When the actor runs playlist list with optional --limit (1..50) and --offset (>= 0) in JSON or --text mode
  Then stdout reports each playlist's id, name, owner, total, public, collaborative, snapshot_id, and pagination counts in both JSON and --text, or an empty state when none exist (D1, D5, I1)

@PL-2 @D13 @D38 @I7
Scenario: Invalid playlist list pagination flags fail fast client-side
  Given the actor passes --limit outside 1..50, negative --offset, or a non-integer numeric flag
  When the actor runs playlist list
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D38, I7)
```

```gherkin
@PL-3 @D1 @D2 @D5 @D6 @D7 @D10 @D13 @D32 @D33 @D34 @D38 @I1 @I2 @I3 @I7
Scenario: List playlist items with raw 1-based slots across tracks, episodes, local, and unavailable entries
  Given a playlist contains tracks, podcast episodes, local tracks, and null/unavailable slots (or is empty)
  When the actor runs playlist items <target> with optional --limit (1..100) and --offset (>= 0) in JSON or --text mode
  Then the Spotify API is queried at GET /playlists/{id}/items with additional_types=track,episode (D6, D33)
  And stdout preserves raw 1-based slot numbers (offset + i + 1), renders unavailable and local slots explicitly without crashing, and reports added_at, pagination counts, and searched when resolved by query with full JSON and --text parity (D1, D32, D34, I1, I2)

@PL-3 @D13 @D38 @I7
Scenario: Invalid playlist items pagination flags fail fast client-side
  Given the actor passes --limit outside 1..100, negative --offset, or a non-integer numeric flag
  When the actor runs playlist items <target>
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D38, I7)
```

## 2. Create & Update Playlists (`playlist create`, `playlist update`)

```gherkin
@PL-4 @D1 @D5 @D6 @D13 @D37 @I1 @I2 @I7
Scenario: Create a playlist with optional description, visibility, and collaborative flags
  Given the actor supplies a non-empty playlist name and optional --description, --public|--private, and --collaborative
  When the actor runs playlist create in JSON or --text mode
  Then Spotify creates the playlist via POST /me/playlists and stdout reports the created playlist details with full JSON and --text parity (D1, D37, I1)

@PL-4 @D13 @D37 @I7
Scenario: Create playlist rejects empty name or conflicting visibility/collaborative flags
  Given the actor omits the name, passes both --public and --private, or combines --public with --collaborative
  When the actor runs playlist create
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D37, I7)
```

```gherkin
@PL-5 @D1 @D4 @D6 @D13 @D34 @D37 @I1 @I3 @I7
Scenario: Update playlist metadata by explicit playlist reference
  Given the actor supplies an explicit playlist URI, legacy playlist URI, share URL, or 22-char bare ID and at least one of --name, --description (including ""), --public|--private, or --collaborative|--no-collaborative
  When the actor runs playlist update in JSON or --text mode
  Then Spotify updates the playlist via PUT /playlists/{id} and stdout reports the updated fields with full JSON and --text parity (D1, D34, D37, I1)

@PL-5 @D4 @D13 @D34 @D37 @I3 @I7
Scenario: Update playlist rejects raw queries, empty updates, and conflicting flags; playlist rename is removed
  Given the actor supplies a raw search query as target playlist, omits all update flags, passes mutually exclusive flags, combines --public with --collaborative, or invokes playlist rename
  When the actor runs the command
  Then invalid playlist update invocations fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D34, D37, I3, I7)
  And playlist rename is not registered as a command (D4, D37)
```

## 3. Add & Replace Playlist Items (`playlist add`, `playlist replace`)

```gherkin
@PL-6 @D1 @D6 @D7 @D9 @D10 @D12 @D13 @D33 @D34 @D36 @D38 @I1 @I3 @I5 @I7 @I8
Scenario: Add tracks and episodes with --uris-file, stdin, advancing --position, 100-URI chunking, and enrichment
  Given an explicit target playlist and one or more tracks or episodes from positional args, --uris-file, and/or stdin -
  When the actor runs playlist add with optional --type track|episode and optional --position (>= 0) in JSON or --text mode
  Then inputs are combined, trimmed, and resolved across tracks and episodes (D10, D33, D38)
  And Spotify receives sequential POST /playlists/{id}/items requests of at most 100 URIs each, advancing position by chunk length when --position is set (D9, D36, I5)
  And stdout reports final snapshot_id, best-effort enriched items, and searched when queries were resolved, with full JSON and --text parity (D1, D12, I1, I8)
```

```gherkin
@PL-7 @D1 @D3 @D6 @D7 @D9 @D10 @D12 @D13 @D33 @D34 @D35 @D38 @I1 @I3 @I5 @I7 @I8
Scenario: Replace playlist items with PUT + POST 100-URI chunking, or empty with --clear
  Given an explicit target playlist and either item inputs (positional, --uris-file, stdin -) or --clear
  When the actor runs playlist replace in JSON or --text mode
  Then for >100 items Spotify receives PUT /playlists/{id}/items with the first 100 URIs followed by sequential POST /playlists/{id}/items chunks of at most 100 URIs (D35, I5)
  And for --clear Spotify receives PUT /playlists/{id}/items with an empty uris array (D35)
  And stdout reports final snapshot_id, best-effort enriched items (when non-empty), and searched when queries were resolved, with full JSON and --text parity (D1, D12, I1, I8)
```

## 4. Remove Playlist Items (`playlist remove`)

```gherkin
@PL-8 @D1 @D6 @D7 @D9 @D10 @D12 @D13 @D32 @D33 @D34 @D36 @D38 @I1 @I3 @I5 @I7 @I8
Scenario: Remove tracks and episodes by direct input, --match, or raw 1-based --index with 100-URI chunking
  Given an explicit target playlist and one or more removal selectors (direct items/--uris-file/-, repeatable --match, repeatable/comma-separated 1-based --index)
  When the actor runs playlist remove in JSON or --text mode
  Then --match matches case-insensitively across track name, artist, episode name, and show while skipping unavailable slots, and --index resolves raw 1-based slots (D32, D36)
  And Spotify receives deduplicated URIs in sequential DELETE /playlists/{id}/items chunks of at most 100 URIs ({ items: [{ uri }] }) (D9, D36, I5)
  And stdout reports final snapshot_id, best-effort enriched items, and searched when queries were resolved, with full JSON and --text parity (D1, D12, I1, I8)

@PL-8 @D32 @D36 @I3 @I7
Scenario: Remove rejects unavailable/local/out-of-range --index and returns NOT_FOUND on 0-match --match
  Given the actor selects an out-of-range, non-integer, unavailable, or local slot via --index, or passes a --match string that matches 0 items
  When the actor runs playlist remove
  Then invalid or non-removable --index fails with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling DELETE (D32, D36, I7)
  And a 0-match --match filter fails with ExitCode.API (3) and ErrorCode.NOT_FOUND before calling DELETE (D36)
```

## 5. Surface Playlist Errors

```gherkin
@PL-9 @D7 @D10 @D13 @D32 @D33 @D34 @D35 @D36 @D37 @D38 @I3 @I7
Scenario: Client-side validation rejects invalid targets, incompatible item types, unreadable files, and empty input sets
  Given the actor supplies a raw query as a mutating playlist target, an incompatible item URI/type (album, playlist, artist, show, audiobook), an unreadable --uris-file, an empty effective input list, --clear combined with items, or a 0-match item search query
  When the actor runs a playlist mutation command
  Then invalid arguments, incompatible types, unreadable files, and empty inputs fail with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling mutating Spotify endpoints (D7, D13, D33, D34, D35, D38, I3, I7)
  And a 0-match item search query fails with ExitCode.API (3) and ErrorCode.NOT_FOUND without mutating the playlist (D7, I3)
```

```gherkin
@PL-10 @D2 @D5 @D9 @D13 @I2
Scenario: Malformed Spotify playlist payloads and HTTP errors fail cleanly at the integration edge
  Given Spotify returns a 200 playlist response that violates the Zod schema, or returns HTTP 404/403
  When the actor runs a playlist command
  Then malformed payloads fail cleanly with ExitCode.API (3) and ErrorCode.API_ERROR instead of throwing an unhandled crash (D5, I2)
  And HTTP 404/403 map cleanly to NOT_FOUND / FORBIDDEN with ExitCode.API (3) (D9, D13)
```
