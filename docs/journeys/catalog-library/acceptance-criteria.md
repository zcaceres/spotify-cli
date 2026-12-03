# Catalog & Library: Acceptance Criteria

A **Human Listener** or **Agent / Script** with an active **Auth Session** searches the Spotify catalog, inspects
**Tracks**, **Albums**, **Artists**, **Shows**, **Episodes**, **Audiobooks**, and **Chapters**, manages saved library
items and followed artists (with `--uris-file`, stdin `-`, 40-URI `/me/library` chunking, and enrichment), and inspects
**User Profile**, top items, and deprecated **Audio Features** / **Recommendations** endpoints. Planned and built slice
by slice ([plan](plan.md)).

Rules that hold whichever journey is involved, and the decisions (D#), questions (U#) and invariants (I#) cited here,
are in [`REQUIREMENTS.md`](../../../REQUIREMENTS.md). These criteria say what Human Listeners and Agents / Scripts can
do and see; they cite rules rather than restate them. Each slice's [spec](specs/) names the criteria it covers.

Each criterion is one or more Gherkin scenarios tagged with its id (`@CL-1`) and the decisions, questions and
invariants it cites. Scenarios that share an id make up one criterion.

## Steps

1. **Search the Catalog (`search`).** The actor searches across one or more catalog entity types (`track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`).
2. **Look Up Core Music Entities (`track`, `track find`, `album`, `album tracks`, `artist`, `artist albums`).** The actor inspects a track, album, or artist (and its tracks or albums) by URI, share URL, bare ID, or search-then-act query.
3. **Look Up Shows, Episodes & Audiobooks (`show`, `show episodes`, `episode`, `audiobook`, `audiobook chapters`).** The actor inspects podcasts and audiobooks with the same resolution and pagination contract.
4. **List & Mutate Saved Library and Followed Artists (`saved`, `save`, `remove`, `following`, `follow`, `unfollow`).** The actor lists saved items or followed artists and mutates `/me/library` across positional inputs, `--uris-file`, and stdin `-` with 40-URI chunking and best-effort enrichment.
5. **Inspect User Profile, Top Items & Deprecated Track Endpoints (`user me`/`me`, `user top`/`top`, `track features`, `track recommendations`).** The actor inspects their profile and top listening items, and calls deprecated analysis/recommendation endpoints with `DEPRECATED` error mapping when restricted.
6. **Surface Catalog & Library Errors.** The actor receives deterministic typed error codes when inputs, files, or Spotify responses fail.

## 1. Search the Catalog (`search`)

```gherkin
@CL-1 @D1 @D2 @D5 @D40 @D44 @D45 @I1 @I2 @I7
Scenario: Search the catalog across single or multiple entity types with null-slot safety
  Given Spotify has matching catalog items (including null filtered slots)
  When the actor runs search <query> with optional --type (track,album,artist,playlist,show,episode,audiobook), --limit (1..50), and --offset (>= 0) in JSON or --text mode
  Then null slots are removed cleanly without crashing (D44, I2)
  And stdout emits typed Search Results buckets with pagination counts and full JSON and --text parity (D1, D5, D45, I1)

@CL-1 @D13 @D44 @I7
Scenario: Search rejects empty query, unknown --type, and invalid pagination flags client-side
  Given the actor omits the query, passes an unsupported --type, passes --limit outside 1..50, or passes a negative or non-integer --offset
  When the actor runs search
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D44, I7)
```

## 2. Look Up Core Music Entities (`track`, `track find`, `album`, `album tracks`, `artist`, `artist albums`)

```gherkin
@CL-2 @D1 @D2 @D5 @D6 @D7 @D10 @D42 @D44 @I1 @I3 @I7 @I8
Scenario: Get track details by URI, share URL, bare ID, or search query, and find canonical track by title and artist
  Given matching tracks exist in Spotify
  When the actor runs track <target> or track find --title <title> --artist <artist> in JSON or --text mode
  Then stdout reports normalized Track metadata (and searched when resolved by query) with full JSON and --text parity (D1, D5, D42, D44, I1, I8)

@CL-2 @D7 @D42 @D44 @I3 @I7
Scenario: Track lookup and track find reject invalid inputs and surface 0-match NOT_FOUND
  Given the actor passes a malformed URI/URL, a non-track URI, missing/empty --title or --artist, or a query with 0 matches
  When the actor runs track or track find
  Then invalid inputs fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D7, D42, D44, I3, I7)
  And a 0-match query or find fails with ExitCode.API (3) and ErrorCode.NOT_FOUND (D7, D42, D44)
```

```gherkin
@CL-3 @D1 @D2 @D5 @D6 @D7 @D10 @D13 @D42 @D44 @D46 @I1 @I3 @I7 @I8
Scenario: Get album details and list album tracks with pagination and search-then-act
  Given an album and its tracks exist in Spotify
  When the actor runs album <target> or album tracks <target> [--limit 1..50] [--offset >= 0] in JSON or --text mode
  Then stdout reports normalized Album details or paginated album tracks (and searched when resolved by query) with full JSON and --text parity (D1, D5, D42, D44, I1, I8)

@CL-3 @D7 @D13 @D42 @D44 @I3 @I7
Scenario: Album commands reject wrong URI types, invalid pagination, and 0-match queries
  Given the actor supplies a non-album URI, out-of-range --limit, negative --offset, or a 0-match query
  When the actor runs album or album tracks
  Then invalid arguments fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D7, D42, D44, I3, I7)
  And a 0-match query fails with ExitCode.API (3) and ErrorCode.NOT_FOUND (D42)
```

```gherkin
@CL-4 @D1 @D2 @D5 @D6 @D7 @D10 @D13 @D41 @D42 @D44 @D46 @I1 @I3 @I7 @I8
Scenario: Get artist details and list artist albums with optional --include-groups
  Given an artist and their albums exist in Spotify
  When the actor runs artist <target> or artist albums <target> [--include-groups album,single,appears_on,compilation] [--limit 1..50] [--offset >= 0] in JSON or --text mode
  Then stdout reports normalized Artist details or paginated albums (and searched when resolved by query) with full JSON and --text parity (D1, D5, D41, D42, D44, I1, I8)

@CL-4 @D7 @D13 @D42 @D44 @I3 @I7
Scenario: Artist commands reject wrong URI types, invalid --include-groups, and invalid pagination
  Given the actor supplies a non-artist URI, an unknown --include-groups value, or invalid --limit/--offset
  When the actor runs artist or artist albums
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling Spotify (D42, D44, I3, I7)
```

## 3. Look Up Shows, Episodes & Audiobooks (`show`, `show episodes`, `episode`, `audiobook`, `audiobook chapters`)

```gherkin
@CL-5 @D1 @D2 @D5 @D6 @D7 @D10 @D13 @D40 @D42 @D44 @D46 @I1 @I3 @I7 @I8
Scenario: Get show details and list show episodes with pagination and search-then-act
  Given a podcast show and its episodes exist in Spotify
  When the actor runs show <target> or show episodes <target> [--limit 1..50] [--offset >= 0] in JSON or --text mode
  Then stdout reports normalized Show details or paginated Episodes (and searched when resolved by query) with full JSON and --text parity (D1, D5, D40, D42, D44, I1, I8)
  And incompatible URI types or invalid pagination fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D42, D44, I3, I7)
```

```gherkin
@CL-6 @D1 @D2 @D5 @D6 @D7 @D10 @D40 @D42 @I1 @I3 @I8
Scenario: Get episode details by URI, share URL, bare ID, or search query
  Given a podcast episode exists in Spotify
  When the actor runs episode <target> in JSON or --text mode
  Then stdout reports normalized Episode details (including show name and duration, plus searched when resolved by query) with full JSON and --text parity (D1, D5, D40, D42, I1, I8)
  And incompatible URI types fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D42, I3)
```

```gherkin
@CL-7 @D1 @D2 @D5 @D6 @D7 @D10 @D13 @D40 @D42 @D44 @D45 @D46 @I1 @I3 @I7 @I8
Scenario: Get audiobook details and list audiobook chapters with pagination and search-then-act
  Given an audiobook and its chapters exist in Spotify
  When the actor runs audiobook <target> or audiobook chapters <target> [--limit 1..50] [--offset >= 0] in JSON or --text mode
  Then stdout reports normalized Audiobook details or paginated Chapters (and searched when resolved by query) with full JSON and --text parity (D1, D5, D40, D42, D44, D45, I1, I8)
  And incompatible URI types or invalid pagination fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D42, D44, I3, I7)
```

## 4. List & Mutate Saved Library and Followed Artists (`saved`, `save`, `remove`, `following`, `follow`, `unfollow`)

```gherkin
@CL-8 @D1 @D2 @D5 @D6 @D13 @D40 @D41 @D44 @D46 @I1 @I2 @I7
Scenario: List saved tracks, albums, shows, episodes, audiobooks, and followed artists
  Given the user has saved library items and followed artists (or empty lists)
  When the actor runs track|album|show|episode|audiobook saved [--limit 1..50] [--offset >= 0] or artist following / following [--limit 1..50] [--after <artist_id>] in JSON or --text mode
  Then stdout reports normalized saved items (including added_at where Spotify returns it) or followed artists with cursor/pagination metadata and full JSON and --text parity (D1, D5, D40, D41, D44, I1, I2)
  And invalid pagination bounds fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D44, I7)
```

```gherkin
@CL-9 @D1 @D3 @D6 @D7 @D9 @D10 @D12 @D13 @D40 @D41 @D43 @I1 @I3 @I5 @I7 @I8
Scenario: Save or remove library items and follow or unfollow artists with batch inputs, 40-URI chunking, and enrichment
  Given the actor supplies items via positional args, --uris-file <path>, and/or stdin - across URIs, share URLs, bare IDs, and search queries (including >40 items)
  When the actor runs track|album|show|episode|audiobook save|remove or artist follow|unfollow (or top-level follow|unfollow) in JSON or --text mode
  Then blank lines and # comments are skipped, resolved URIs are deduplicated preserving first-seen order, and Spotify receives sequential PUT or DELETE /me/library?uris=... chunks of at most 40 URIs (D10, D43, I5)
  And best-effort enrichment attaches items without failing already-succeeded mutations when metadata lookup fails (D12, D43, I8)
  And stdout emits status, uris, ids, optional items, and optional searched with full JSON and --text parity (D1, D43, I1)

@CL-9 @D7 @D10 @D13 @D43 @I3 @I7
Scenario: Library and follow mutations reject invalid inputs, unreadable files, empty batches, and 0-match queries
  Given the actor supplies a malformed or wrong-type URI, an unreadable --uris-file, an empty effective input list, or a 0-match search query
  When the actor runs save, remove, follow, or unfollow
  Then malformed/wrong-type URIs, unreadable files, and empty inputs fail client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT before calling /me/library (D7, D43, I3, I7)
  And a 0-match search query fails with ExitCode.API (3) and ErrorCode.NOT_FOUND before calling /me/library (D7, D43)
```

## 5. Inspect User Profile, Top Items & Deprecated Track Endpoints (`user me`/`me`, `user top`/`top`, `track features`, `track recommendations`)

```gherkin
@CL-10 @D1 @D5 @D6 @D13 @D41 @D44 @D46 @I1 @I7
Scenario: Get current user profile and list top artists or tracks with normalized --time-range
  Given an authenticated user profile and top artists/tracks exist in Spotify
  When the actor runs user me / me or user top / top <artists|tracks> [--time-range short|medium|long|short_term|medium_term|long_term] [--limit 1..50] [--offset >= 0] in JSON or --text mode
  Then shorthand --time-range values normalize to Spotify's short_term/medium_term/long_term query values (D44)
  And stdout reports normalized User Profile or top items with full JSON and --text parity (D1, D5, D41, I1)
  And invalid top type, invalid --time-range, or invalid pagination fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D44, I7)
```

```gherkin
@CL-11 @D1 @D3 @D5 @D7 @D13 @D44 @D45 @D46 @I1 @I3 @I7
Scenario: Get track audio features and recommendations, translating 403/404 restrictions into DEPRECATED
  Given the actor runs track features <target> or track recommendations with at least one seed (--seed-tracks, --seed-artists, or --seed-genres) and optional --limit (1..100)
  When Spotify returns Audio Features or Recommendations
  Then stdout emits normalized Audio Features or Recommendations with full JSON and --text parity (D1, D3, D5, D45, I1)
  When Spotify returns HTTP 403 or 404 on either endpoint
  Then the command fails with ExitCode.API (3) and ErrorCode.DEPRECATED (D3, D44)
  When the actor omits all seeds, passes an invalid --limit, or passes a non-track URI to track features
  Then the command fails client-side with ExitCode.ARGS (1) and ErrorCode.INVALID_ARGUMENT (D44, I3, I7)
```

## 6. Surface Catalog & Library Errors

```gherkin
@CL-12 @D5 @D9 @D13 @D16 @I2
Scenario: Surface malformed Spotify payloads, API errors, rate limits, and network failures cleanly
  Given Spotify returns a malformed JSON payload, HTTP 404, HTTP 403, HTTP 429, or a network/timeout failure on a catalog or library command
  When the actor runs the command
  Then malformed JSON fails with ExitCode.API (3) and ErrorCode.API_ERROR (D5, I2)
  And HTTP 404, 403, and 429 fail with ExitCode.API (3) and NOT_FOUND, FORBIDDEN, or RATE_LIMITED (D9, D13, D16)
  And network or timeout failures fail with ExitCode.NETWORK (4) and ErrorCode.NETWORK_ERROR (D9, D13)
```
