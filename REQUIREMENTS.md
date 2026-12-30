# spotify-cli Requirements

<!-- Next ids: D51 · U7 · I11 (earlier ids compacted; see git log --grep <id>) -->

What is true however spotify-cli is used: terminology, rules, invariants (I#), decisions (D#) and open questions (U#).
One numbering covers every journey; a new decision, question or invariant takes the next number, whichever journey
raised it. Everything here says what's true now; git keeps how it got there (`git log --grep D7`). Ids never move: a
number is never reused, and compacted ids remain searchable in git history.

What each journey's users can do and see is in its acceptance criteria, which cite these rules:

- **Auth:** Human Listener or Agent / Script authenticates via PKCE, checks Auth Status, runs resilient authenticated requests with refresh, and logs out ([acceptance criteria](docs/journeys/auth/acceptance-criteria.md)).
- **Playback:** Human Listener or Agent / Script inspects active playback, devices, queue, and history, controls transport and device transfer, starts playback via URIs/URLs/IDs/search, and queues tracks or episodes ([acceptance criteria](docs/journeys/playback/acceptance-criteria.md)).
- **Playlists:** Human Listener or Agent / Script inspects playlists and items (tracks, episodes, local, unavailable), creates and updates playlists, and adds, removes, or replaces items with 100-URI chunking, `--uris-file`/stdin, and enrichment ([acceptance criteria](docs/journeys/playlists/acceptance-criteria.md)).
- **Catalog & Library:** Human Listener or Agent / Script searches the Spotify catalog, inspects tracks, albums, artists, shows, episodes, and audiobooks, manages saved library items and followed artists with 40-URI chunking and batch inputs, and inspects user profile, top items, and deprecated track endpoints ([acceptance criteria](docs/journeys/catalog-library/acceptance-criteria.md)).
- **Metadata Cache:** Human Listener or Agent / Script benefits from local `<type>:<id>` LRU enrichment caching with a 30-day TTL and passive read population, inspects Cache Status, clears the cache idempotently, and bypasses cache I/O cleanly with `--no-cache` ([acceptance criteria](docs/journeys/cache/acceptance-criteria.md)).

## Sources

Living external contracts behind this system. Re-read them before deciding something they cover.

- [Spotify Web API documentation](https://developer.spotify.com/documentation/web-api): endpoints, OAuth 2.0 PKCE, scopes, rate limits, and Nov 2024 / Feb 2026 API changes.

## Terminology

The vocabulary. Documents, code and harness commands use these words and no others; a new word, or a change to one,
is a decision. Each entry cites the decisions behind it. A noun marked *(derived)* is computed from others, never
stored, and its entry says how.

### Actors

- **Agent / Script:** an automated caller (AI agent, shell pipeline, cron job) invoking `spotify` and consuming JSON or `--text` output and exit codes (D1).
- **Human Listener:** a person running `spotify` interactively in a terminal to authenticate, control playback, search, and manage playlists or library items (D1).
- **Spotify Developer App Owner:** the person who registers a Spotify Developer app (Client ID and `http://127.0.0.1:8888/callback` redirect URI) used by the CLI for OAuth 2.0 PKCE authentication (D11).

### Nouns

- **Track:** a music track in Spotify's catalog, identified by a Spotify ID/URI (D2).
- **Album:** a music album containing tracks, identified by a Spotify ID/URI (D2).
- **Artist:** a music artist/creator in Spotify's catalog, identified by a Spotify ID/URI (D2).
- **Playlist:** a user- or Spotify-curated ordered collection of playlist items, identified by a Spotify ID/URI and versioned by a `snapshot_id` (D2, D6).
- **Playlist Summary:** a trimmed Playlist projection returned by `list playlists` (`GET /me/playlists`) containing `id`, `uri`, `name`, `description`, `owner`, `public`, `collaborative`, `total`, and `snapshot_id` (omitting `followers`), distinct from full Playlist and enrichment Item Summary (D2, D6).
- **Playlist Item:** an ordered 1-based slot in a playlist (`position`, `added_at`, `added_by`, `is_local`, and `entry`) referencing a Playlist Item Entry (D2, D6, D32, D33).
- **Playlist Item Entry:** the 4-variant discriminated payload (`track`, `episode`, `local`, or `unavailable`) nested inside a Playlist Item slot's `entry` field, distinct from Playable Item (`Track | Episode` on playback endpoints) (D2, D32, D33).
- **Show / Episode / Audiobook:** non-music audio catalog entities exposed by the Spotify Web API (D2).
- **Chapter:** an ordered chapter of an Audiobook returned by `audiobook chapters` (`GET /audiobooks/{id}/chapters`) (D2).
- **Saved Item:** a user's saved library entry (`SavedItem<T>`) returned by `<type> saved` (`GET /me/tracks|albums|shows|episodes|audiobooks`), pairing a normalized catalog entity (`item`) with its optional ISO-8601 `added_at` timestamp (omitted by Spotify on audiobooks) (D2, D5).
- **Album Track:** a simplified Track projection (`AlbumTrack`) returned by `album tracks` (`GET /albums/{id}/tracks`) with `track_number`, `disc_number`, and `explicit` while omitting parent `album` (D2, D5).
- **Artist Album:** a simplified Album projection (`ArtistAlbum`) returned by `artist albums` (`GET /artists/{id}/albums`) omitting `label` (D2, D5, D6).
- **Search Results:** typed multi-bucket catalog matches returned by `search` (`tracks`, `albums`, `artists`, `playlists`, `shows`, `episodes`, `audiobooks`) with Spotify `null` slots removed (D2, D5, D13).
- **Audio Features:** deprecated per-track audio analysis metrics (`danceability`, `energy`, `tempo`, etc.) returned by `track features` for extended-quota apps (D3, D13).
- **Recommendations:** deprecated seed-based track recommendations returned by `track recommendations` for extended-quota apps (D3, D13).
- **Device:** a Spotify Connect playback target (desktop, mobile, speaker, web player) (D2, D6).
- **Playback State:** the active playback session — device, playing/paused status, progress, shuffle, repeat, Playback Context, and currently playing Playable Item (D2, D3, D6, D28).
- **Currently Playing:** the currently-playing snapshot returned by `now` (`GET /me/player/currently-playing`) — playing/paused/not-playing status, progress, Playback Context, and Playable Item, omitting device, shuffle, and repeat (D2, D28).
- **Playable Item:** a Track or Episode returned by playback endpoints (`player state`, `now`, `queue`), distinct from Playlist Item (D2, D26).
- **Playback Context:** the active playback container (`type` and `uri` for an album, playlist, artist, or show) returned on Playback State, Currently Playing, and Play History (D25, D28).
- **Queue:** the currently playing Playable Item and upcoming Playable Items queued for playback (D2, D6).
- **Play History:** recently played items with timestamps and Playback Contexts (D2, D6).
- **User Profile:** the authenticated Spotify user's account profile (D2, D6).
- **Entity Reference** *(derived)*: a parsed CLI input classified as a Spotify URI, `open.spotify.com` share URL, 22-character base-62 ID, or search query (D7, D10).
- **Resolved Match** *(derived)*: the top catalog match returned by search-then-act for a query, reported in `searched` alongside the resolved item (D7, D10, D12).
- **Item Summary:** normalized human/agent-readable metadata (`type`, `id`, `name`, plus `artist`/`album` for tracks/albums, `owner` for playlists, `publisher` for shows, `show` for episodes, and `authors` for audiobooks) cached locally and used to enrich mutation outputs (D2, D5, D8, D12).
- **Auth Session:** stored OAuth 2.0 PKCE token set (`access_token`, `refresh_token`, `expires_at` in Unix ms, `scope` as `string[]`) persisted at `~/.spotify-cli/tokens.json` (D11, D12).
- **Auth Status** *(derived)*: `valid`, `expired`, `corrupted`, or `not_logged_in`, computed from the stored Auth Session and the Clock (D11, D12).
- **Client Config:** persisted Spotify app Client ID at `~/.spotify-cli/config.json`, overridden by `--client-id` or `SPOTIFY_CLIENT_ID` (D11).
- **Retry Plan:** bounded retry delay or immediate failure outcome for an HTTP `429` response (D9).
- **HTTP Response Outcome:** classified empty (`204`/non-JSON `2xx`) or JSON result of a Spotify Web API response (D9, D13).
- **Metadata Cache:** file-backed LRU store at `~/.spotify-cli/cache.json` (`version: 2`, max 500 entries, `<type>:<id>` key, 30-day TTL) holding Cache Entries (D8).
- **Cache Key** *(derived)*: namespaced `<type>:<id>` identifier (`CacheKey`) computed from `EntityType` and entity ID via `cacheKey` to isolate entity types in Metadata Cache (D8, I4).
- **Cache Entry:** a single stored record inside Metadata Cache pairing an Item Summary with `cachedAt` (Unix ms when fetched from Spotify) and `accessedAt` (Unix ms of most recent read/write for LRU eviction) (D8).
- **Cache Status** *(derived)*: `ready`, `empty`, or `corrupted` plus `entries`, `expired_entries`, `max_entries`, `ttl_days`, and `path`, computed from the stored Metadata Cache file and the Clock (D8).

### Verbs

- **login / logout / check auth status / refresh session:** authenticate via PKCE (local callback or `--no-browser` paste), delete stored tokens, inspect Auth Status, or exchange a `refresh_token` at Spotify Accounts (proactively within 60s of expiry or reactively once on HTTP `401`) and persist the updated Auth Session atomically while preserving omitted or empty `refresh_token`/`scope` (`completeRefresh` is the pure exchange-completion verb in `src/auth/verbs.ts`) (D6, D11, D15).
- **send API request / plan rate limit retry / classify response:** execute an authenticated Spotify Web API request (`api-request` in the harness) with token refresh, 15s timeout, bounded `429` retry planning, and deterministic HTTP response classification (D9, D11, D13).
- **play / pause / skip next / skip prev / seek / set volume / set shuffle / set repeat / transfer / get state / get now / list devices / get recent:** control and inspect active Spotify playback and devices (D3, D6).
- **list queue / add to queue:** inspect upcoming queue items or append an item to the playback queue (D6, D10, D12).
- **classify playback error:** map a Spotify playback HTTP error response (`NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`, `NOT_FOUND`, `FORBIDDEN`, or `API_ERROR`) into a typed `PlaybackError`, kept separate from HTTP-level `classify response` so playback error reasons stay inside `src/playback/` (D29).
- **search / find track:** search the Spotify catalog by query and type, or look up an exact track by title and artist (D2, D6).
- **get item / list saved / save / remove / follow / unfollow / list following / list top:** inspect catalog entities (track, album, artist, show, episode, audiobook) and manage the user's saved library and followed artists (D2, D3, D6, D10).
- **list album tracks / list artist albums / list show episodes / list audiobook chapters:** list paginated child entities of an Album, Artist, Show, or Audiobook (D2, D6, D10, D13).
- **get user profile:** fetch the authenticated Spotify user's User Profile (`user me` / `me`) (D2, D6).
- **get audio features / get recommendations:** fetch deprecated track Audio Features (`track features`) or seed-based track Recommendations (`track recommendations`), mapping Spotify `403`/`404` responses to `DEPRECATED` (D3, D13).
- **get playlist / list playlists / list playlist items / add playlist items / remove playlist items / replace playlist items / create playlist / update playlist:** read, curate, and update playlists (D3, D6, D10).
- **check cache status / clear cache / get cache entry / put cache entry:** inspect Cache Status (exiting `0` with `ready`, `empty`, or `corrupted`), purge the local Metadata Cache idempotently, look up a fresh Cache Entry by Cache Key (`getCacheEntry`, updating `accessedAt` on hit while keeping `cachedAt` fixed for the 30-day TTL), or store one or more Cache Entries (`putCacheEntry`/`putCacheEntries`) with 500-entry sliding LRU eviction (D8, I4).

## External Systems

Everything outside the system that it talks to, time included. Each is mocked in `src/integrations/<system>/`. When a
system computes a value for us, its rule for it is recorded here, as that system's, not as a D#.

| System | What we need from it | Source |
|---|---|---|
| Spotify Web API (`api.spotify.com/v1`) | Playback control, catalog lookup/search, playlist management, library/follow mutations, user profile/history. Enforces OAuth scopes, rate limits (`429` + `Retry-After`), batch size limits (40 URIs on `/me/library`, 100 URIs on `/playlists/{id}/items`), Feb 2026 `/items` playlist shapes & dev-mode batch GET removal, and Nov 2024 restrictions on audio-features/recommendations. | D2, D3, D5, D9 |
| Spotify Accounts (`accounts.spotify.com`) | OAuth 2.0 PKCE authorization and token exchange / refresh. | D11 |
| Local HTTP Callback Server (`127.0.0.1:8888/callback`) | Receives OAuth authorization code and CSRF `state` from browser redirect during interactive login. | D11 |
| OS Browser Opener | Launches the system browser (`open`, `cmd /c start`, `xdg-open`) to Spotify's authorize URL during interactive login. | D11 |
| Local Filesystem (`~/.spotify-cli/` & `--uris-file`) | Persists Auth Session, Client Config, Metadata Cache, and reads user-provided batch input files. | D8, D10, D11 |
| Terminal I/O (`stdout`, `stderr`, `stdin`) | Emits JSON or `--text` output to `stdout`, structured errors and operational notices to `stderr`, reads batch input (`-`) and `--no-browser` callback URLs from `stdin`, and exits with typed exit codes. | D1, D9, D10, D11, D13 |
| Process Environment | Reads `SPOTIFY_CLIENT_ID` and user home directory. | D11 |
| Clock | Current time in ms for token expiry checks, cache LRU/TTL timestamps, and HTTP retry/timeout behavior. | D8, D9, D11 |

## Functional Requirements

### Output & CLI Contract
- Every command outputs structured JSON to `stdout` by default and supports `--text` as a co-equal human/low-token view with full field parity (D1, D5, I1).
- Commands are organized into canonical resource groups (`auth`, `player`, `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`, `user`, `search`, `cache`) with top-level playback shortcuts (`now`, `play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `queue`, `devices`, `transfer`, `recent`; `player state` lives under `player` only) and user/artist shortcuts (`me`, `top`, `following`, `follow`, `unfollow`) (D6).
- CLI flag parsing declares boolean flags explicitly so they never consume following positional arguments, handles `--text=false` / `--no-cache[=true|false]` / `--no-browser[=true|false]` / `--play[=true|false]` accurately, stops flag scanning at `--`, strictly validates base-10 integers without trimming surrounding whitespace (rejecting floats, whitespace-padded numbers, trailing characters, and out-of-range/negative bounds), rejects unsupported flags and extra positional arguments across all commands, and supports `-h` alongside `--help` on all subcommands (D13, I7).
- Errors are written to `stderr` with typed `ErrorCode`s and deterministic exit codes (`0` success, `1` args, `2` auth, `3` API, `4` network), while operational notices (`waiting_for_login`, `rate_limited`) are emitted to `stderr` without an `Error:` prefix in `--text` mode (D9, D13).

### Auth & Token Lifecycle
- `auth login` runs OAuth 2.0 PKCE (`response_type=code`, `code_challenge_method=S256`, no client secret) requesting 16 scopes (including `user-read-playback-position`), resolving the Client ID in order `--client-id` → `SPOTIFY_CLIENT_ID` → `~/.spotify-cli/config.json`, printing the authorize URL immediately to `stderr`, launching the OS browser (`cmd /c start` on Windows; keeping the local server running if browser launch fails), failing fast with `OAUTH_FAILED` if port `8888` is in use, keeping the local callback server alive across stray requests (returning HTTP `404` on non-`/callback` paths) until valid callback or 120s timeout, mapping malformed `200` token-exchange JSON to `OAUTH_FAILED`, and persisting Client Config alongside Auth Session only after token exchange succeeds (D11, I6).
- `auth login --no-browser[=true|false]` skips launching a browser/local server and requires pasting the full redirected callback URL from `stdin` (validating exact origin+path `http://127.0.0.1:8888/callback`, CSRF `state`, and `code`; rejecting empty/whitespace `stdin` with `OAUTH_FAILED`) for headless and SSH environments (D11).
- `auth status` always exits `0` and reports `valid`, `expired`, `corrupted` (with `TOKEN_CORRUPTED`), or `not_logged_in`, surfacing corrupt token files distinctly rather than collapsing them into `not_logged_in`; reading legacy space-separated string `scope` in `tokens.json` upgrades cleanly to `string[]` (D11, I6).
- `auth logout` deletes `tokens.json` idempotently (exiting `0` even when already logged out) while preserving Client Config (`config.json`) (D11).
- Both `auth login` and `auth status` emit `scope` as `string[]` and `expires_at` in Unix milliseconds (D12, I9).
- Expired tokens are refreshed proactively within 60 seconds of expiry and reactively once on HTTP `401` (operating independently so a single request may perform up to 2 refreshes), persisted via atomic rename (`0o600`), preserving existing `refresh_token` and `scope` if Spotify omits them or returns an empty `scope` string, and mapping malformed `200` refresh JSON payloads to `TOKEN_EXPIRED` (exit `2`) (D11, D15, I6).

### Input Identification, Search-then-Act & Enrichment
- Every entity reference accepts `spotify:<type>:<id>` URIs (normalizing legacy `spotify:user:<user>:playlist:<id>` to `spotify:playlist:<id>`), `https://open.spotify.com/<type>/<id>` share URLs (including optional `/intl-xx/` locale prefixes and query parameters), 22-character base-62 IDs, and search-then-act queries (using `limit=10` on `/search` to skip Spotify's leading `null` slots), rejecting empty/whitespace inputs (D7, D10).
- Malformed URIs/URLs and incompatible URI types fail fast with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` before any API call; zero-match search-then-act queries fail fast with `NOT_FOUND` (`ExitCode.API`, 3) (D7, I3).
- All multi-item mutations (`playlist add/remove/replace`, library save/remove, artist follow/unfollow) accept positional arguments, `--uris-file <path>` (unreadable/missing file → `ExitCode.ARGS` / `INVALID_ARGUMENT`), and stdin `-`, trimming whitespace, ignoring blank lines and `#` comments, and failing with `INVALID_ARGUMENT` when the effective input list is empty (D10, D13).
- Every item mutation enriches its output consistently on a best-effort basis (`items?` omitted if lookup fails so mutations never fail), including `queue add` when passed a `spotify:` URI, preserves any search-resolved `ItemSummary` when deduplicating duplicate batch URIs across both playlists and library mutations, uses explicit action-specific output schemas, and reports `searched` whenever search-then-act resolved a query (D5, D10, D12, I8).

### Playback, Catalog, Playlists & Library
- **Playback:** Covers `player state`, `now`, transport (`play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`), `queue` / `queue add`, `devices`, `transfer`, and `recent` under `player <subcommand>` and top-level shortcuts (`player state` under `player` only). Passes `additional_types=track,episode` on `GET /me/player` and `GET /me/player/currently-playing`; handles idle (`204` → `{ status: "not_playing" }`), paused, track, episode, and ad states without crashing; emits typed `TransportResult` statuses (`paused`, `skipped_next`, `skipped_previous`, `seeked`, `volume_set`, `shuffle_set`, `repeat_set`, `transferred`); enforces client-side bounds (`seek >= 0`, `volume 0..100`, `play --offset >= 0`, `--position >= 0`, rejecting `--offset`/`--type` on bare resume, rejecting `audiobook` URI directly on `play`, rejecting `track`/`episode` under `--context`, requiring explicit container `--type` when `--context` is bare ID/query, `recent --limit 1..50`, `--after >= 0`, `--before >= 0`, rejecting simultaneous `--after` + `--before`); and maps Spotify `NO_ACTIVE_DEVICE` (`404`) and `PREMIUM_REQUIRED` (`403`) to dedicated `ErrorCode`s (D2, D3, D6, D13, D25, D26, D28, D29, I2, I7).
- **Playlists:** Covers `playlist` get/list/items/add/remove/replace/create/update (dropping `playlist rename`) aligned with Spotify's Feb 2026 `/items` contract (`parsePlaylist` falls back from `items.total` to legacy `tracks.total` if absent; `/search?type=episode` tolerates omitted `show` on `SimplifiedEpisodeObject`). Passes `additional_types=track,episode`; counts raw 1-based slots including `unavailable` (`item: null`) and `local` entries; requires explicit URI/URL/ID targets on playlist mutations (allowing search-then-act on reads); validates `playlist list --limit 1..50`, `playlist items --limit 1..100`, `--offset >= 0`, `--position >= 0`, and positive 1-based `--index`; auto-sets `public: false` on `playlist create --collaborative`, omits empty `--description` on `create` while sending `""` to clear on `update`, rejects `--public` + `--collaborative` and empty `--name` on `update`; chunks `add` (advancing `--position`), `replace` (`PUT` first 100 + `POST` remainder, or `--clear`), and `remove` (`--match` rejecting empty strings and skipping `unavailable`/`local` slots, deduplicated preserving first-seen order) at 100 URIs, emitting `{ status: "added" | "replaced" | "removed", snapshot_id, uris, items?, searched? }` or `{ status: "cleared", snapshot_id }` (D2, D3, D6, D10, D12, D13, D32, D33, D34, D36, D37, I2, I5, I7).
- **Catalog & Library:** Covers full Spotify Web API parity across tracks, albums, artists, shows, episodes, and audiobooks: `search`, `track` (`<target>`, `find` using `track:"<escaped>" artist:"<escaped>"` with `limit=10`, `saved`, `save`, `remove`, `features`, `recommendations`), `album` (`<target>`, `tracks`, `saved`, `save`, `remove`), `artist` (`<target>`, `albums`, `following`, `follow`, `unfollow`, omitting removed Feb 2026 `/artists/{id}/top-tracks` and `/artists/{id}/related-artists`), `show` (`<target>`, `episodes`, `saved`, `save`, `remove`), `episode` (`<target>`, `saved`, `save`, `remove`), `audiobook` (`<target>`, `chapters`, `saved`, `save`, `remove`), and `user` (`me`, `top <artists|tracks>`). Supports search-then-act on all single-item catalog reads including `track features`; validates `--limit 1..50` (`1..100` on `track recommendations`), `--offset >= 0`, non-empty `--after` cursor on `artist following`, comma-separated trimmed/deduplicated tokens on `search --type`, `artist albums --include-groups`, and `track recommendations` seeds, and `--time-range short|medium|long` (or `*_term`); silently drops `null` slots across catalog/library/top/recommendations list responses while rejecting missing entity keys on saved wrappers with `API_ERROR`; chunks `/me/library` mutations at 40 URIs deduplicated in first-seen order; and translates `403`/`404` on `track features`/`track recommendations` into `ErrorCode.DEPRECATED` (D2, D3, D6, D10, D13, D43, I2, I5, I7).

### Caching & HTTP Resilience
- The local Metadata Cache at `~/.spotify-cli/cache.json` (`version: 2`) stores up to 500 LRU Item Summaries keyed by `<type>:<id>` with a fixed 30-day TTL (`cachedAt` fixed, `accessedAt` sliding LRU), using a lazy single read and at most one atomic `0o600` flush per command (swallowing flush failures best-effort). Populated passively from direct single-item reads, `playlist create`, search-then-act, and mutation enrichment (`playlist update --name` refreshes an already-cached playlist entry in place without inserting when uncached); bypassed with zero disk I/O via `--no-cache[=true|false]` (stopping at `--`); inspected via `cache status` (always exit `0`; 0-entry v2 file reports `status: "empty"`, corrupt file reports `status: "corrupted"` with `entries: 0, expired_entries: 0`); and purged idempotently via `cache clear` (rejecting unsupported flags/args with `INVALID_ARGUMENT`) (D8, D13, D15, I4).
- All Spotify API responses are parsed at the integration boundary with Zod into typed domain nouns, preserving `ExitCode.AUTH` errors unchanged across adapters and providing safe raw-payload fallback in legacy text formatters (D5, I2).
- Every HTTP request enforces a 15-second timeout, batch mutations automatically chunk to Spotify's limits (40 URIs for `/me/library`, 100 URIs for `/playlists/{id}/items`), and only HTTP `429` is retried (up to 3 total attempts, `Retry-After` floored at 1s and capped at 60s with immediate `RATE_LIMITED` failure above 60s, linear `1000 * attempt` ms fallback when `Retry-After` is missing/unparseable, and no sleep after the final failed attempt), mapping other `4xx` statuses to `API_ERROR` (D9, D13, I5).

## Non-Functional Requirements

- **Security & Privacy:** Auth tokens, client config, and cache files are stored in `~/.spotify-cli/` (`0o700`) via atomic writes with `0o600` permissions; committed fixtures and tests contain zero personal PII and never touch the user's real `~/.spotify-cli/` directory (D8, D11, D14, I4, I6, I10).
- **Platforms & Distribution:** Ship standalone compiled Bun binaries with zero runtime dependencies for 5 targets (`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`), publish updates to the Homebrew tap, derive `VERSION` from `package.json`, and include an MIT `LICENSE` file in the repository root (D14).
- **Documentation & API Reference:** Every exported function, type, and interface carries TSDoc comments; TypeDoc excludes `*.test.ts` and test fixtures and publishes the HTML API reference at `site/api/`; CLI `--help` usage strings, the single-page docs site (`site/`), and `site/llms.txt` stay aligned with actual commands, flags, exit codes, and error codes (D1, D14).
- **Verification & CI Quality Gates:** CI runs linting (`biome`), typechecking (`tsc --noEmit`), the entire unit and scenario test suite, and fixture validation against the live bounded-context domain parsers on every push and pull request (D5, D14).

## Invariants

Statements that must always be true, however the system is used, in whatever order things happen, and whatever data
the outside world sends.

**Status:** *Decided* invariants follow from a decision or requirement (the source column), or were confirmed
directly. *Proposed* ones were inferred while building and need confirming. *Placeholder* ones describe a stand-in
for an undecided rule and will change with it.

| # | Invariant | Source | Status |
|---|---|---|---|
| I1 | Every command defines both JSON and `--text` output with full field parity; neither mode silently drops fields present in the other. | D1, D5 | Decided |
| I2 | Every external Spotify Web API response is validated at the integration edge before domain or formatter code reads it; non-track items (episodes, shows, ads, `null` entries) never cause unhandled runtime crashes. | D2, D5 | Decided |
| I3 | Malformed Spotify URIs/URLs and incompatible URI types always fail client-side with `ExitCode.ARGS` (1) before any Spotify API call is made; raw unresolved search queries are never interpolated into API resource paths. | D7 | Decided |
| I4 | Cached metadata entries are always namespaced by `<type>:<id>`, expire after 30 days, are stored with `0o600` permissions, and are neither read nor written when `--no-cache` is passed. | D8 | Decided |
| I5 | Every HTTP call has a bounded timeout, batch mutations never exceed Spotify's per-request URI limit (40 for `/me/library`, 100 for `/playlists/{id}/items`), and `429` retry never sleeps after the final failed attempt. | D9, D36, D43 | Decided |
| I6 | Token and config files are written atomically with `0o600` permissions (inside a `0o700` directory); a failed `auth login` never writes or overwrites `Client Config` or `Auth Session`; a corrupted token file is never misreported as `not_logged_in`; and token refresh never wipes existing scopes when Spotify omits `scope`. | D11 | Decided |
| I7 | Boolean CLI flags never consume a following positional argument; non-integer numeric arguments and invalid `--text=` values always fail with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT`. | D13 | Decided |
| I8 | Every item mutation enriches its output consistently regardless of whether the caller supplied a URI, URL, bare ID, or search query, and reports `searched` whenever search-then-act resolved a query. | D10, D12 | Decided |
| I9 | Auth outputs (`auth login` and `auth status`) always represent `scope` as `string[]` and `expires_at` as Unix milliseconds. | D12 | Decided |
| I10 | Committed fixtures and tests contain zero personal PII and never read or mutate the user's real `~/.spotify-cli/` directory. | D14 | Decided |

## Not Yet in Scope

- `--all` automatic multi-page pagination across paged list endpoints (D13).
- `--market <iso>` country/market override flag on catalog and playback queries (D13).
- `--dry-run` preview mode for mutating commands (D13).
- Playlist cover image upload/management or collaborative folder organization.
- Multi-account profile switching (single active Auth Session in `~/.spotify-cli/tokens.json`).

## Decision Log

### D1. Dual-mode equal output contract (JSON and `--text`)

- **Decided (2026-11-28):** `spotify-cli` serves AI agents/scripts and human terminal users as co-equal actors. Default JSON `stdout` and `--text` `stdout`/`stderr` are co-equal output contracts with full field parity (no silently omitted fields like artist names, scopes, expiry, or paused state in `--text`).

### D2. Maximum Spotify Web API audio catalog parity

- **Decided (2026-11-28):** Support the full audio catalog exposed by the current Spotify Web API — tracks, albums, artists, playlists, shows, episodes, audiobooks (including `show`/`episode`/`audiobook` catalog & library commands and `search --type audiobook`), and ad/unavailable items — with parity across playback, queue, search, playlists, and library so non-track items are modeled cleanly and never crash the CLI.

### D3. Retained deprecated commands and removed dev-mode endpoints

- **Decided (2026-11-28):** Keep Nov 2024 restricted endpoints (`track features`, `track recommendations`) returning clear `DEPRECATED` errors for dev-mode apps while continuing to work for extended-quota apps, wire up exposed Web API capabilities (`player state`, `playlist replace`, `artist` lookup), and omit Spotify's removed Feb 2026 dev-mode `/artists/{id}/top-tracks` and `/artists/{id}/related-artists` endpoints.

### D5. Edge Zod parsing and explicit domain/output contracts

- **Decided (2026-11-28):** Validate all Spotify Web API responses with Zod at the integration boundary into clean typed domain nouns, and define explicit CLI output contracts so JSON output, `--text` formatters, and mocks stay in sync and schema drift fails loudly.

### D6. Canonical resource-grouped CLI hierarchy with top-level shortcuts

- **Decided (2026-11-28):** Organize the v1.0 CLI into 12 canonical resource groups (`auth`, `player`, `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`, `user`, `search`, `cache`), renaming `playlist tracks` → `playlist items` and dropping redundant `playlist rename` in favor of `playlist update`, while exposing ergonomic top-level shortcuts for playback (`now`, `play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `queue`, `devices`, `transfer`, `recent`; `player state` stays under `player` only), user (`me`, `top`), and artists (`follow`, `unfollow`, `following`).

### D7. Unified input identification, share URLs, and fail-fast validation

- **Decided (2026-11-28):** Entity references accept `spotify:<type>:<id>` URIs (normalizing legacy `spotify:user:<user>:playlist:<id>`), `https://open.spotify.com/<type>/<id>` URLs (with optional `/intl-xx/` prefixes and query params), 22-character base-62 IDs, and (where search-then-act applies) natural-language queries, rejecting empty/whitespace input. Malformed URIs/URLs or incompatible URI types fail fast with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT`. Zero-match search-then-act fails fast with `NOT_FOUND` (`ExitCode.API`, 3) instead of passing raw query text to mutating endpoints.

### D8. Local Metadata Cache v2, `--no-cache` bypass, and passive read population

- **Decided (2026-11-30):** Persist `~/.spotify-cli/cache.json` as Zod-validated `version: 2` (`<type>:<id>` keys, `{ summary, cachedAt, accessedAt }`, 500-entry sliding LRU on `accessedAt`, fixed 30-day TTL on `cachedAt`, `0o600` atomic writes in a `0o700` dir, lazy single read and at most one flush per command, swallowing flush failures best-effort). Corrupt or legacy v1 files degrade cleanly to empty while `cache status` (always exit `0`) reports `corrupted` (`entries: 0, expired_entries: 0`); 0-entry v2 files report `empty`. `cache clear` is idempotent (exit `0`, failing with `API_ERROR` only on OS delete failure). Global `--no-cache[=true|false]` (stopping at `--`) is a pure zero-I/O bypass. Direct single-item reads, `playlist create`, search-then-act, and enrichment passively populate cache; `playlist update --name` refreshes an already-cached playlist entry in place without inserting when uncached.

### D9. HTTP resilience, `429`-only retry policy, batch chunking, and stderr separation

- **Decided (2026-11-28):** Enforce a 15s per-request HTTP timeout, automatically chunk batch mutations to Spotify limits (40 URIs for `/me/library`, 100 URIs for `/playlists/{id}/items`), and retry only HTTP `429` (up to 3 total attempts; fail fast on `5xx`/network so callers own retry policy). Floor `Retry-After` at 1s and cap at 60s (immediate `RATE_LIMITED` failure above 60s; linear `1000 * attempt` ms fallback when missing/unparseable; never sleep after the final attempt). Emit operational notices (`waiting_for_login`, `rate_limited`) to `stderr` cleanly without an `Error:` prefix in `--text` mode.

### D10. Universal search-then-act and batch inputs

- **Decided (2026-11-28):** Support search-then-act (`limit=10` to skip Spotify leading `null` slots) everywhere a catalog item is targeted — playback `play`/`queue add`, library/playlist-item/follow mutations, and all single-item catalog reads including `track features` (excluding playlist *target* mutations per D34) — always reporting `searched` when resolved. Support `--uris-file <path>` and stdin `-` (one entry per line, trimming whitespace, ignoring blank lines and `#` comments) on all multi-item mutations (`playlist add/remove/replace`, library save/remove, artist follow/unfollow).

### D11. Hardened PKCE auth lifecycle, `--no-browser`, and token refresh

- **Decided (2026-11-28):** Run OAuth 2.0 PKCE (`S256`, 16 scopes including `user-read-playback-position`) with dedicated `ErrorCode.OAUTH_FAILED` (`ExitCode.AUTH`, 2). Print authorize URL immediately to `stderr`, fix Windows browser launch (`cmd /c start`), keep the local `127.0.0.1:8888/callback` server alive across stray requests/browser-launch failures (returning `404` on non-`/callback` paths), fail fast on `EADDRINUSE` suggesting `--no-browser`, and require full redirected callback URL paste in `--no-browser[=true|false]` mode so CSRF `state` and redirect origin/path are validated. Persist `tokens.json` and `config.json` via atomic `0o600` writes only after token exchange succeeds (I6). Perform proactive (60s window) and reactive (once on `401`) refresh independently (up to 2 refreshes per request), preserving `refresh_token` and `scope` on omission or empty string. `auth status` always exits `0` (surfacing `TOKEN_CORRUPTED` distinctly and upgrading legacy string `scope`); `auth logout` is idempotent and preserves `config.json`.

### D12. Consistent best-effort mutation enrichment and output contracts

- **Decided (2026-12-29):** Enrich item mutations consistently on a best-effort basis (`items?` omitted if lookup fails so succeeded mutations never fail) across URIs, share URLs, bare IDs, and search queries — including `play` and `queue add` when passed a `spotify:` URI — using explicit action-specific output schemas (`status`/`snapshot_id` + optional `items` + optional `searched`). When deduplicating duplicate batch URIs in first-seen order (both playlist and library/follow mutations), preserve any search-resolved `ItemSummary` attached to a duplicate entry so best-effort enrichment avoids redundant lookups. Standardize auth outputs so `auth login` and `auth status` both emit `scope` as `string[]` and `expires_at` in Unix ms (I9).

### D13. Strict client-side CLI validation and accurate exit/error codes

- **Decided (2026-12-29):** Register boolean flags explicitly so they never swallow following positional arguments; stop flag scanning at `--`; honor `=true|false` values and reject invalid values, unsupported flags, and extra positional arguments across every command group (including `auth` and `player`); strictly validate base-10 integers without trimming surrounding whitespace (rejecting whitespace-padded numbers like `" 10 "` uniformly) and enforce per-command bounds across playback, playlists, catalog, search, user, and deprecated commands; support `-h` alongside `--help` everywhere; and enforce accurate `ExitCode` (`0`–`4`) and `ErrorCode` mapping (`ExitCode.ARGS` for unreadable `--uris-file`, empty batch inputs, and malformed URIs; `API_ERROR` for other `4xx`). Defer `--all`, `--market`, and `--dry-run` to Not Yet in Scope.

### D14. Packaging, documentation, privacy, and CI quality gates

- **Decided (2026-12-29):** Derive `VERSION` from `package.json` as a single source of truth; include an MIT `LICENSE` file; scrub personal PII from `fixtures/` and isolate tests from `~/.spotify-cli/`; keep the TSDoc requirement on all exported symbols while excluding `*.test.ts` from TypeDoc (publishing HTML API docs at `site/api/` alongside the single-page `site/` docset and `site/llms.txt`); run lint, typecheck, ALL tests, and CI fixture validation directly against the live bounded-context domain parsers (retiring the legacy `src/schemas/` layer); and ship 5-target Bun binaries (`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`) plus the Homebrew tap.

### D15. Atomic-rename persistence instead of lockfiles for concurrent writes

- **Decided (2026-11-28):** Concurrent token refreshes and cache flushes coordinate via atomic temp-file rename (`0o600`, last-write-wins, cleaning up temp files on failure) rather than cross-process lockfiles, avoiding stale-lock hazards across crashes and OSes.

### D25. `play` input resolution, `--type` default, and context auto-routing

- **Decided (2026-11-28):** In `play <input>`, bare 22-character IDs and natural-language queries default to searching/playing `track`, overridable via `--type track|album|artist|playlist|show|episode`. Container types (`album`, `playlist`, `artist`, `show`) auto-route to Spotify's `context_uri`, while single playable items (`track`, `episode`) route to `uris`. Combining `--uri`/positional target with `--context`, passing `--type`/`--offset` on bare resume, playing an `audiobook` URI directly, passing `track`/`episode` under `--context`, or using `--context` with a bare ID/query without an explicit container `--type` all fail client-side with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` (D7, D10, I3).

### D26. Playback episode parity and `additional_types`

- **Decided (2026-11-28):** `queue add` accepts both `track` and `episode` (via URI, share URL, bare ID as `track`, or query with optional `--type track|episode`) and rejects incompatible types (`album`, `playlist`, `artist`, `show`, `audiobook`) client-side with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` (I3). `GET /me/player` and `GET /me/player/currently-playing` always pass `additional_types=track,episode` so podcast episodes and ads are modeled without crashing (D2, I2).

### D28. Idle, paused, episode, and ad playback output contract

- **Decided (2026-11-28):** Both `player state` and `now` exit `0` with `{ status: "not_playing" }` when Spotify returns HTTP `204`. When playback is active, both JSON and `--text` expose playing/paused status, item type (`track`, `episode`, `ad`, or `unknown`), title + artist/show, and progress/duration, with `player state` additionally exposing device (`id`, `name`, `type`, `volume_percent`, `is_active`, `is_restricted`), `shuffle_state`, and `repeat_state` (D1, D2, I1, I2).

### D29. Dedicated `NO_ACTIVE_DEVICE` and `PREMIUM_REQUIRED` error codes

- **Decided (2026-11-28):** Add `ErrorCode.NO_ACTIVE_DEVICE` and `ErrorCode.PREMIUM_REQUIRED` (`ExitCode.API`, 3) when Spotify returns `error.reason === "NO_ACTIVE_DEVICE"` (HTTP `404`) or `error.reason === "PREMIUM_REQUIRED"` (HTTP `403`), surfacing Spotify's error message while preserving `NOT_FOUND` and `FORBIDDEN` for other `404`/`403` responses (D9, D13).

### D32. Raw 1-based playlist slot indexing and unavailable/local slots

- **Decided (2026-11-29):** `playlist items` and `playlist remove --index` count raw 1-based Spotify slots so displayed item numbers always match `--index`. Unavailable (`item: null`) slots are modeled explicitly as `PlaylistItem.entry = { kind: "unavailable" }` (rendered as `(unavailable)` in `--text`) and local tracks (`is_local: true`) are rendered cleanly without crashing. Selecting an unavailable or local slot via `--index` (which has no removable Spotify URI) fails with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` (D2, D5, I2).

### D33. Playlist episode parity and `additional_types`

- **Decided (2026-11-29):** `GET /playlists/{id}` and `GET /playlists/{id}/items` always pass `additional_types=track,episode` so podcast episodes are returned as typed `Episode` items rather than `null`. `playlist add`, `playlist remove`, and `playlist replace` accept both `track` and `episode` URIs/share URLs, default bare 22-character IDs and search queries to `track` with optional `--type track|episode`, and reject incompatible types (`album`, `playlist`, `artist`, `show`, `audiobook`) client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` (D2, D7, D10, D26, I2, I3).

### D34. Safe target playlist resolution (reads vs. mutations)

- **Decided (2026-11-29):** Playlist read commands (`playlist <target>`, `playlist items <target>`) accept playlist URIs (including legacy `spotify:user:<user>:playlist:<id>`), `open.spotify.com` share URLs, 22-character bare IDs, and search-then-act queries (`type=playlist`, reporting `searched` when resolved and failing with `NOT_FOUND` on 0 matches). Playlist mutating commands (`playlist add`, `playlist remove`, `playlist replace`, `playlist update`) require an explicit playlist URI, legacy playlist URI, share URL, or 22-character bare ID and reject raw search queries or non-playlist URIs client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` to prevent accidental mutation of the wrong playlist (D7, D10, I3).

### D36. Playlist item mutation chunking (`add`, `replace`, `remove`)

- **Decided (2026-11-29):** `playlist add` with `--position <n>` rejects negative/non-integer positions client-side and advances `position += chunk.length` for each subsequent 100-URI chunk so insertion order is preserved. `playlist replace` replaces `>100` items via `PUT /playlists/{id}/items` (first 100) followed by sequential `POST` chunks of up to 100 URIs, or empties a playlist with `--clear` (`{ uris: [] }`, mutually exclusive with item inputs). `playlist remove` rejects empty `--match`, matches case-insensitively across track name, artist names, episode name, and show name (skipping unavailable and local slots), fails with `NOT_FOUND` (`ExitCode.API`, 3) on zero matches, validates `--index` as positive 1-based integers within playlist length (`ExitCode.ARGS`, 1), and sends deduplicated URIs preserving first-seen order in 100-URI `DELETE /playlists/{id}/items` chunks (`{ items: [{ uri }] }`) returning the final `snapshot_id` (D7, D9, D12, D32, D33, I5).

### D37. `playlist create` and `playlist update` flag rules

- **Decided (2026-11-29):** `playlist create <name>` supports `--description <text>` (omitted when empty `""`), `--public|--private` (mutually exclusive), and `--collaborative` (auto-setting `public: false` when `--private` is omitted). `playlist update <id>` requires at least one of `--name` (rejecting empty/whitespace), `--description` (`""` clears), `--public|--private`, or `--collaborative|--no-collaborative` (mutually exclusive pairs). Both reject combining `--public` and `--collaborative` client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` because Spotify requires collaborative playlists to be private (D6, D13, I7).

### D43. Unified library & follow mutation contract and 40-URI chunking

- **Decided (2026-11-29):** Library and follow mutations (`track|album|show|episode|audiobook save|remove`, `artist follow|unfollow`, and top-level `follow`/`unfollow`) accept positional inputs, `--uris-file <path>`, and stdin `-` (ignoring blank lines and `#` comments; failing with `ExitCode.ARGS` 1 on missing/unreadable files or empty effective inputs), resolve URIs, share URLs, 22-character IDs, and search-then-act queries while rejecting incompatible URI types client-side (`I3`), deduplicate resolved URIs preserving first-seen order, send sequential `PUT`/`DELETE /me/library?uris=...` requests chunked at 40 URIs (`I5`), perform best-effort metadata enrichment (`I8`), and emit `{ status: "saved" | "removed" | "followed" | "unfollowed", uris, ids, items?, searched? }` (D3, D7, D9, D10, D12, D13, I3, I5, I7, I8).

## Undecided Questions

*(None — all open questions are resolved.)*
