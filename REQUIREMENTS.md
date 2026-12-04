# spotify-cli Requirements

What is true however spotify-cli is used: terminology, rules, invariants (I#), decisions (D#) and open questions (U#).
One numbering covers every journey; a new decision, question or invariant takes the next number, whichever journey
raised it. Everything here says what's true now; git keeps how it got there (`git log --grep D7`). Ids never move: a
number is never reused, a resolved question points to its decision under [Resolved questions](#resolved-questions),
and a withdrawn decision keeps its heading as one line.

What each journey's users can do and see is in its acceptance criteria, which cite these rules:

- **Auth:** Human Listener or Agent / Script authenticates via PKCE, checks Auth Status, runs resilient authenticated requests with refresh, and logs out ([acceptance criteria](docs/journeys/auth/acceptance-criteria.md)).
- **Playback:** Human Listener or Agent / Script inspects active playback, devices, queue, and history, controls transport and device transfer, starts playback via URIs/URLs/IDs/search, and queues tracks or episodes ([acceptance criteria](docs/journeys/playback/acceptance-criteria.md)).
- **Playlists:** Human Listener or Agent / Script inspects playlists and items (tracks, episodes, local, unavailable), creates and updates playlists, and adds, removes, or replaces items with 100-URI chunking, `--uris-file`/stdin, and enrichment ([acceptance criteria](docs/journeys/playlists/acceptance-criteria.md)).
- **Catalog & Library:** Human Listener or Agent / Script searches the Spotify catalog, inspects tracks, albums, artists, shows, episodes, and audiobooks, manages saved library items and followed artists with 40-URI chunking and batch inputs, and inspects user profile, top items, and deprecated track endpoints ([acceptance criteria](docs/journeys/catalog-library/acceptance-criteria.md)).
- **Metadata Cache:** Human Listener or Agent / Script benefits from local `<type>:<id>` LRU enrichment caching with a 30-day TTL and passive read population, inspects Cache Status, clears the cache idempotently, and bypasses cache I/O cleanly with `--no-cache` ([acceptance criteria](docs/journeys/cache/acceptance-criteria.md)).

## Sources

Where the context came from: briefs, documents, designs, tickets, code, people. Re-read them before deciding
something they cover.

- [Codebase](src/): Bun/TypeScript CLI implementation (81 registered commands across 12 resource groups, PKCE auth, API client, functional-DDD bounded contexts, LRU metadata cache, formatters, Zod schemas, and tests).
- [README](README.md) & [CHANGELOG](CHANGELOG.md): project overview, install instructions, known limitations, and release history.
- [Website & Docs](site/): single-page static site (`site/index.html`, `site/styles.css`, `site/app.js`, `site/llms.txt`), command spec (`docs/commands.md`), and TypeDoc API generation.
- [Fixtures](fixtures/) & [fixture validator](scripts/validate-fixtures.ts): recorded Spotify Web API responses and schema validation script, audited 2026-11-28.
- [CI & Release workflows](.github/workflows/): `ci.yml`, `docs.yml`, `release.yml` (cross-platform binaries + Homebrew tap), audited 2026-11-28.
- [Spotify Web API documentation](https://developer.spotify.com/documentation/web-api): endpoints, OAuth 2.0 PKCE, scopes, rate limits, and Nov 2024 / Feb 2026 API changes.

## Terminology

The vocabulary. Documents, code and harness commands use these words and no others; a new word, or a change to one,
is a decision. Each entry cites the decisions behind it. An entry marked *(proposed)* was inferred, not confirmed. A
noun marked *(derived)* is computed from others, never stored, and its entry says how.

### Actors

- **Agent / Script:** an automated caller (AI agent, shell pipeline, cron job) invoking `spotify` and consuming JSON or `--text` output and exit codes (D1).
- **Human Listener:** a person running `spotify` interactively in a terminal to authenticate, control playback, search, and manage playlists or library items (D1).
- **Spotify Developer App Owner:** the person who registers a Spotify Developer app (Client ID and `http://127.0.0.1:8888/callback` redirect URI) used by the CLI for OAuth 2.0 PKCE authentication (D11).

### Nouns

- **Track:** a music track in Spotify's catalog, identified by a Spotify ID/URI (D2).
- **Album:** a music album containing tracks, identified by a Spotify ID/URI (D2).
- **Artist:** a music artist/creator in Spotify's catalog, identified by a Spotify ID/URI (D2).
- **Playlist:** a user- or Spotify-curated ordered collection of playlist items, identified by a Spotify ID/URI and versioned by a `snapshot_id` (D2, D6).
- **Playlist Summary:** a trimmed Playlist projection returned by `list playlists` (`GET /me/playlists`) containing `id`, `uri`, `name`, `description`, `owner`, `public`, `collaborative`, `total`, and `snapshot_id` (omitting `followers`), distinct from full Playlist and enrichment Item Summary (D2, D6, D39).
- **Playlist Item:** an ordered 1-based slot in a playlist (`position`, `added_at`, `added_by`, `is_local`, and `entry`) referencing a Playlist Item Entry (D2, D6, D32, D33, D39).
- **Playlist Item Entry:** the 4-variant discriminated payload (`track`, `episode`, `local`, or `unavailable`) nested inside a Playlist Item slot's `entry` field, distinct from Playable Item (`Track | Episode` on playback endpoints) (D2, D32, D33, D39).
- **Show / Episode / Audiobook:** non-music audio catalog entities exposed by the Spotify Web API (D2, D40).
- **Chapter:** an ordered chapter of an Audiobook returned by `audiobook chapters` (`GET /audiobooks/{id}/chapters`) (D2, D40, D45).
- **Saved Item:** a user's saved library entry (`SavedItem<T>`) returned by `<type> saved` (`GET /me/tracks|albums|shows|episodes|audiobooks`), pairing a normalized catalog entity (`item`) with its optional ISO-8601 `added_at` timestamp (omitted by Spotify on audiobooks) (D2, D5, D40, D46).
- **Album Track:** a simplified Track projection (`AlbumTrack`) returned by `album tracks` (`GET /albums/{id}/tracks`) with `track_number`, `disc_number`, and `explicit` while omitting parent `album` (D2, D5, D46).
- **Artist Album:** a simplified Album projection (`ArtistAlbum`) returned by `artist albums` (`GET /artists/{id}/albums`) omitting `label` (D2, D5, D41, D46).
- **Search Results:** typed multi-bucket catalog matches returned by `search` (`tracks`, `albums`, `artists`, `playlists`, `shows`, `episodes`, `audiobooks`) with Spotify `null` slots removed (D2, D5, D40, D44, D45).
- **Audio Features:** deprecated per-track audio analysis metrics (`danceability`, `energy`, `tempo`, etc.) returned by `track features` for extended-quota apps (D3, D44, D45).
- **Recommendations:** deprecated seed-based track recommendations returned by `track recommendations` for extended-quota apps (D3, D44, D45).
- **Device:** a Spotify Connect playback target (desktop, mobile, speaker, web player) (D2, D6).
- **Playback State:** the active playback session — device, playing/paused status, progress, shuffle, repeat, Playback Context, and currently playing Playable Item (D2, D3, D6, D28, D31).
- **Currently Playing:** the currently-playing snapshot returned by `now` (`GET /me/player/currently-playing`) — playing/paused/not-playing status, progress, Playback Context, and Playable Item, omitting device, shuffle, and repeat (D2, D28, D31).
- **Playable Item:** a Track or Episode returned by playback endpoints (`player state`, `now`, `queue`), distinct from Playlist Item (D2, D26, D31).
- **Playback Context:** the active playback container (`type` and `uri` for an album, playlist, artist, or show) returned on Playback State, Currently Playing, and Play History (D25, D28, D31).
- **Queue:** the currently playing Playable Item and upcoming Playable Items queued for playback (D2, D6, D31).
- **Play History:** recently played items with timestamps and Playback Contexts (D2, D6, D31).
- **User Profile:** the authenticated Spotify user's account profile (D2, D6).
- **Entity Reference** *(derived)*: a parsed CLI input classified as a Spotify URI, `open.spotify.com` share URL, 22-character base-62 ID, or search query (D7, D10).
- **Resolved Match** *(derived)*: the top catalog match returned by search-then-act for a query, reported in `searched` alongside the resolved item (D7, D10, D12).
- **Item Summary:** normalized human/agent-readable metadata (`type`, `id`, `name`, and `artist`/`album` where applicable) cached locally and used to enrich mutation outputs (D5, D8, D12).
- **Auth Session:** stored OAuth 2.0 PKCE token set (`access_token`, `refresh_token`, `expires_at` in Unix ms, `scope` as `string[]`) persisted at `~/.spotify-cli/tokens.json` (D11, D12).
- **Auth Status** *(derived)*: `valid`, `expired`, `corrupted`, or `not_logged_in`, computed from the stored Auth Session and the Clock (D11, D12).
- **Client Config:** persisted Spotify app Client ID at `~/.spotify-cli/config.json`, overridden by `--client-id` or `SPOTIFY_CLIENT_ID` (D11).
- **Retry Plan:** bounded retry delay or immediate failure outcome for an HTTP `429` response (D9, D16, D23).
- **HTTP Response Outcome:** classified empty (`204`/non-JSON `2xx`) or JSON result of a Spotify Web API response (D9, D13, D23).
- **Metadata Cache:** file-backed LRU store at `~/.spotify-cli/cache.json` (`version: 2`, max 500 entries, `<type>:<id>` key, 30-day TTL) holding Cache Entries (D8, D48).
- **Cache Key** *(derived)*: namespaced `<type>:<id>` identifier (`CacheKey`) computed from `EntityType` and entity ID via `cacheKey` to isolate entity types in Metadata Cache (D8, D50, I4).
- **Cache Entry:** a single stored record inside Metadata Cache pairing an Item Summary with `cachedAt` (Unix ms when fetched from Spotify) and `accessedAt` (Unix ms of most recent read/write for LRU eviction) (D8, D48, D49).
- **Cache Status** *(derived)*: `ready`, `empty`, or `corrupted` plus `entries`, `expired_entries`, `max_entries`, `ttl_days`, and `path`, computed from the stored Metadata Cache file and the Clock (D8, D47, D48, D49).

### Verbs

- **login / logout / check auth status / refresh session:** authenticate via PKCE (local callback or `--no-browser` paste), delete stored tokens, inspect Auth Status, or exchange a `refresh_token` at Spotify Accounts (proactively within 60s of expiry or reactively once on HTTP `401`) and persist the updated Auth Session atomically while preserving omitted `refresh_token` and `scope` (D6, D11, D15, D21, D22).
- **send API request / plan rate limit retry / classify response:** execute an authenticated Spotify Web API request with token refresh, 15s timeout, bounded `429` retry planning, and deterministic HTTP response classification (D9, D11, D13, D16, D21, D23).
- **play / pause / skip next / skip prev / seek / set volume / set shuffle / set repeat / transfer / get state / get now / list devices / get recent:** control and inspect active Spotify playback and devices (D3, D6).
- **list queue / add to queue:** inspect upcoming queue items or append an item to the playback queue (D6, D10, D12).
- **classify playback error:** map a Spotify playback HTTP error response (`NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`, `NOT_FOUND`, `FORBIDDEN`, or `API_ERROR`) into a typed `PlaybackError`, distinct from HTTP-level `classify response` (D29, D31).
- **search / find track:** search the Spotify catalog by query and type, or look up an exact track by title and artist (D2, D6).
- **get item / list saved / save / remove / follow / unfollow / list following / list top:** inspect catalog entities (track, album, artist, show, episode, audiobook) and manage the user's saved library and followed artists (D2, D3, D6, D10).
- **list album tracks / list artist albums / list show episodes / list audiobook chapters:** list paginated child entities of an Album, Artist, Show, or Audiobook (D2, D40, D41, D42, D44, D46).
- **get user profile:** fetch the authenticated Spotify user's User Profile (`user me` / `me`) (D2, D6, D41, D46).
- **get audio features / get recommendations:** fetch deprecated track Audio Features (`track features`) or seed-based track Recommendations (`track recommendations`), mapping Spotify `403`/`404` responses to `DEPRECATED` (D3, D44, D45, D46).
- **get playlist / list playlists / list playlist items / add playlist items / remove playlist items / replace playlist items / create playlist / update playlist:** read, curate, and update playlists (D3, D6, D10).
- **check cache status / clear cache / get cache entry / put cache entry:** inspect Cache Status (exiting `0` with `ready`, `empty`, or `corrupted`), purge the local Metadata Cache idempotently, look up a fresh Cache Entry by Cache Key (updating `accessedAt` on hit while keeping `cachedAt` fixed for the 30-day TTL), or store one or more Cache Entries with 500-entry sliding LRU eviction (D8, D47, D48, D49, D50, I4).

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
- Commands are organized into canonical resource groups (`auth`, `player`, `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`, `user`, `search`, `cache`) with ergonomic top-level playback shortcuts (`now`, `play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `queue`, `devices`, `transfer`, `recent`) and user/artist shortcuts (`me`, `top`, `following`, `follow`, `unfollow`) (D4, D6, D41).
- CLI flag parsing declares boolean flags explicitly so they never consume following positional arguments, handles `--text=false` accurately, rejects non-integer numeric inputs and negative offsets/positions, and supports `-h` alongside `--help` on all subcommands (D13, I7).
- Errors are written to `stderr` with typed `ErrorCode`s and deterministic exit codes (`0` success, `1` args, `2` auth, `3` API, `4` network), while operational notices (`waiting_for_login`, `rate_limited`) are emitted to `stderr` without an `Error:` prefix in `--text` mode (D9, D13).

### Auth & Token Lifecycle
- `auth login` runs OAuth 2.0 PKCE without a client secret requesting 16 scopes (including `user-read-playback-position`), resolving the Client ID in order `--client-id` → `SPOTIFY_CLIENT_ID` → `~/.spotify-cli/config.json`, printing the authorize URL immediately to `stderr`, launching the OS browser (using `cmd /c start` on Windows; keeping the local server running if browser launch fails), failing fast with `OAUTH_FAILED` if port `8888` is in use, keeping the local callback server alive across stray requests until valid callback or 120s timeout, and persisting Client Config alongside Auth Session only after token exchange succeeds (D11, D18, D19, D20).
- `auth login --no-browser` skips launching a browser/local server and requires pasting the full redirected callback URL from `stdin` so CSRF `state` is validated for headless and SSH environments (D11, D18).
- `auth status` always exits `0` and reports `valid`, `expired`, `corrupted` (with `TOKEN_CORRUPTED`), or `not_logged_in`, surfacing corrupt token files distinctly rather than collapsing them into `not_logged_in` (D11, D17, I6).
- `auth logout` deletes `tokens.json` idempotently (exiting `0` even when already logged out) while preserving Client Config (`config.json`) (D17).
- Both `auth login` and `auth status` emit `scope` as `string[]` and `expires_at` in Unix milliseconds (D12, I9).
- Expired tokens are refreshed proactively within 60 seconds of expiry and reactively once on HTTP `401` (operating independently so a single request may perform up to 2 refreshes), persisted via atomic rename (`0o600`), preserving existing `refresh_token` and `scope` if Spotify omits them on refresh (D11, D15, D21, I6).

### Input Identification, Search-then-Act & Enrichment
- Every entity reference accepts `spotify:<type>:<id>` URIs (including legacy `spotify:user:<user>:playlist:<id>`), `https://open.spotify.com/<type>/<id>` URLs, 22-character base-62 IDs, and search-then-act queries (D7, D10).
- Malformed URIs/URLs and incompatible URI types fail fast with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` before any API call; zero-match search-then-act queries fail fast with `NOT_FOUND` (`ExitCode.API`, 3) (D7, I3).
- All multi-item mutations (`playlist add/remove/replace`, library save/remove, artist follow/unfollow) accept positional arguments, `--uris-file <path>`, and stdin `-` (ignoring blank lines and `#` comments) (D10).
- Every item mutation enriches its output consistently (including `queue add` when passed a `spotify:` URI) using explicit action-specific output schemas and reports `searched` whenever a query was resolved (D5, D10, D12, I8).

### Playback, Catalog, Playlists & Library
- Playback commands cover active state (`player state`), currently playing (`now`), transport (`play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`), `queue` / `queue add`, `devices`, `transfer`, and `recent` under both `player <subcommand>` and top-level shortcuts, handling idle (`204`), paused, tracks, episodes, and ads without crashing, enforcing strict client-side numeric/flag validation, and surfacing `NO_ACTIVE_DEVICE` / `PREMIUM_REQUIRED` cleanly (D2, D3, D6, D24–D30, I2, I7).
- Catalog and library commands provide maximum Spotify Web API parity across tracks, albums, artists, shows, episodes, and audiobooks, including `search`, `track find`, `artist` lookup/albums/follow, `user` profile/top (with top-level shortcuts), and library saved/save/remove (D2, D3, D6, D40–D42).
- Deprecated commands (`track features`, `track recommendations`) remain available for extended-quota apps and translate `403`/`404` into `ErrorCode.DEPRECATED` (D3).
- Playlist commands (`playlist` get/list/items/add/remove/replace/create/update) align with Spotify's Feb 2026 `/items` contract, drop redundant `playlist rename`, pass `additional_types=track,episode`, count raw 1-based slots for `null`/unavailable entries, support track + episode mutations, enforce safe target playlist resolution, validate pagination/create/update/batch inputs strictly, and chunk mutations at 100 URIs (D2, D3, D4, D6, D32–D38, I2, I5, I7).

### Caching & HTTP Resilience
- The local Metadata Cache at `~/.spotify-cli/cache.json` stores up to 500 LRU Item Summaries keyed by `<type>:<id>` with a 30-day TTL, flushed at most once per command, populated passively from direct single-item reads and search-then-act as well as mutation enrichment, bypassed cleanly (no reads or writes) via `--no-cache`, inspected via `cache status`, and purged via `cache clear` (D8, D47, I4).
- All Spotify API responses are parsed at the integration boundary with Zod into typed domain nouns (D5, I2).
- Every HTTP request enforces a 15-second timeout, batch mutations automatically chunk to Spotify's limits (40 URIs for `/me/library`, 100 URIs for `/playlists/{id}/items`), and only HTTP `429` is retried (up to 3 total attempts, `Retry-After` floored at 1s and capped at 60s with immediate `RATE_LIMITED` failure above 60s, and no sleep after the final failed attempt) (D9, D16, I5).

## Non-Functional Requirements

- **Security & Privacy:** Auth tokens, client config, and cache files are stored in `~/.spotify-cli/` (`0o700`) via atomic writes with `0o600` permissions; committed fixtures and tests contain zero personal PII and never touch the user's real `~/.spotify-cli/` directory (D8, D11, D14, I4, I6, I10).
- **Platforms & Distribution:** Ship standalone compiled Bun binaries with zero runtime dependencies for 5 targets (`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`), publish updates to the Homebrew tap, derive `VERSION` from `package.json`, and include an MIT `LICENSE` file in the repository root (D14).
- **Documentation & API Reference:** Every exported function, type, and interface carries TSDoc comments; TypeDoc excludes `*.test.ts` and test fixtures and publishes the HTML API reference at `site/api/`; CLI `--help` usage strings, the single-page docs site (`site/`), and `site/llms.txt` stay aligned with actual commands, flags, exit codes, and error codes (D1, D14).
- **Verification & CI Quality Gates:** CI runs linting (`biome`), typechecking (`tsc --noEmit`), the entire unit and scenario test suite, and fixture validation on every push and pull request (D5, D14).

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
| I4 | Cached metadata entries are always namespaced by `<type>:<id>`, expire after 30 days, are stored with `0o600` permissions, and are neither read nor written when `--no-cache` is passed. | D8, D47 | Decided |
| I5 | Every HTTP call has a bounded timeout, batch mutations never exceed Spotify's per-request URI limit (40 for `/me/library`, 100 for `/playlists/{id}/items`), and `429` retry never sleeps after the final failed attempt. | D9 | Decided |
| I6 | Token and config files are written atomically with `0o600` permissions (inside a `0o700` directory); a failed `auth login` never writes or overwrites `Client Config` or `Auth Session`; a corrupted token file is never misreported as `not_logged_in`; and token refresh never wipes existing scopes when Spotify omits `scope`. | D11, D20 | Decided |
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

- **Decided (2026-11-28):** Support the full audio catalog exposed by the current Spotify Web API — tracks, albums, artists, playlists, as well as episodes, shows, audiobooks, and ad/unavailable items where returned — with parity across playback, queue, search, playlists, and library so non-track items are modeled cleanly and never crash the CLI.

### D3. Expanded command surface with retained deprecated commands

- **Decided (2026-11-28):** Keep deprecated Spotify commands (`track features`, `track recommendations`) returning clear `DEPRECATED` errors for apps without extended quota mode, AND expand scope to wire up unwired API capabilities (`getPlaybackState`, `replacePlaylistTracks`, `artist` lookup) and other exposed Spotify Web API parity gaps.

### D4. Breaking v1.0 canonical CLI hierarchy

- **Decided (2026-11-28):** Breaking CLI renames are permitted for a v1.0 cleanup to establish a clean, unified command hierarchy aligned with canonical Terminology (e.g. grouping `auth login`/`logout`/`status`, dropping redundant `playlist rename` in favor of `playlist update`, grouping `artist` commands).

### D5. Edge Zod parsing and explicit domain/output contracts

- **Decided (2026-11-28):** Validate all Spotify Web API responses with Zod at the integration boundary into clean typed domain nouns, and define explicit CLI output contracts so JSON output, `--text` formatters, and mocks stay in sync and schema drift fails loudly.

### D6. Canonical resource-grouped CLI hierarchy with top-level playback shortcuts

- **Decided (2026-11-28):** Organize the v1.0 CLI into canonical resource groups (`auth`, `player`, `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`, `user`, `search`, `cache`), rename playlist contents to `playlist items` (matching Spotify's Feb 2026 `/items` API and supporting tracks + episodes), and also expose top-level playback shortcuts (`now`, `play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `queue`, `devices`, `transfer`, `recent`) for ergonomic daily use.

### D7. Unified input identification, share URLs, and fail-fast validation

- **Decided (2026-11-28):** Entity references accept `spotify:<type>:<id>` URIs (including legacy `spotify:user:<user>:playlist:<id>`), `https://open.spotify.com/<type>/<id>` URLs, 22-character base-62 IDs, and (where search-then-act applies) natural-language queries. Malformed URIs/URLs or incompatible URI types fail fast with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT`. When search-then-act returns 0 matches, fail fast with `NOT_FOUND` (`ExitCode.API`, 3) instead of passing raw query text to mutating endpoints.

### D8. Local metadata cache policy

- **Decided (2026-11-30):** Maintain `~/.spotify-cli/cache.json` as a 500-entry LRU cache keyed by `<type>:<id>` with a 30-day TTL, `0o600` file permissions (`0o700` dir), atomic writes flushed at most once per command, plus a global `--no-cache` flag, `cache status`, and `cache clear`.

### D9. HTTP resilience, rate-limit handling, batch chunking, and stderr separation

- **Decided (2026-11-28):** Enforce a per-request HTTP timeout (15s default), automatically chunk batch mutations to Spotify limits (40 URIs for `/me/library`, 100 URIs for `/playlists/{id}/items`), retry HTTP `429` with a capped `Retry-After` without sleeping after the final failed attempt, and emit operational notices (`waiting_for_login`, `rate_limited`) to `stderr` cleanly without an `Error:` prefix in `--text` mode.

### D10. Universal search-then-act and batch inputs

- **Decided (2026-11-28):** Support search-then-act everywhere a catalog item is targeted (playback `play`/`queue add`, library/playlist/follow mutations, and single-item lookups like `track`/`album`/`artist`/`playlist`/`show`/`episode`/`audiobook`), always reporting `searched` when a query was resolved. Support `--uris-file <path>` and stdin `-` (one entry per line, trimming whitespace, ignoring blank lines and `#` comments) on all multi-item mutations (`playlist add/remove/replace`, library save/remove, artist follow/unfollow).

### D11. Hardened PKCE auth lifecycle and `--no-browser` manual callback

- **Decided (2026-11-28):** Persist `tokens.json` and `config.json` via atomic `0o600` writes inside a `0o700` directory; perform reactive 401 refresh-and-retry once in addition to proactive 60s expiry refresh; preserve existing `scope` if Spotify omits it on refresh; surface `TOKEN_CORRUPTED` distinctly in `auth status`; keep the local callback server alive across stray requests; fix Windows browser launch (`cmd /c start`); print the authorize URL immediately to `stderr`; and support `--no-browser` manual callback URL paste for headless/SSH environments.

### D12. Consistent mutation enrichment and output contracts

- **Decided (2026-11-28):** Always enrich item mutations (including `queue add` when passed a `spotify:` URI so URI vs bare ID behaves identically), use explicit action-specific output schemas (`status`/`snapshot_id` + `items` + optional `searched`), and standardize auth outputs so both `auth login` and `auth status` emit `scope` as `string[]` and `expires_at` in Unix milliseconds.

### D13. Strict CLI flag parsing and accurate exit/error codes

- **Decided (2026-11-28):** Register boolean flags explicitly so they never swallow a following positional argument; honor `--text=false` and reject invalid values; strictly validate integers (rejecting floats like `"3.14"`, trailing garbage like `"2abc"`, and negative offsets/positions); support `-h` alongside `--help` on all subcommands; and enforce accurate `ExitCode` (`0`–`4`) and `ErrorCode` mapping (including `ExitCode.ARGS` for unreadable `--uris-file` and malformed URIs). Defer `--all`, `--market`, and `--dry-run` to Not Yet in Scope.

### D14. Packaging, documentation, privacy, and CI quality gates

- **Decided (2026-11-28):** Derive `VERSION` from `package.json` as a single source of truth; include an MIT `LICENSE` file; scrub personal PII from `fixtures/` and isolate tests from `~/.spotify-cli/`; keep the TSDoc requirement on all exported symbols while excluding `*.test.ts` from TypeDoc; run lint, typecheck, ALL tests, and fixture validation in CI; and ship 5-target Bun binaries (`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`) plus the Homebrew tap.

### D15. Atomic-rename token persistence for concurrent refresh

- **Decided (2026-11-28):** Concurrent token refreshes coordinate via atomic temp-file rename (`0o600`, last-write-wins) rather than a cross-process lockfile, avoiding stale-lock hazards across crashes and OSes. Resolves U1.

### D16. HTTP 429-only retry policy with 60s `Retry-After` cap

- **Decided (2026-11-28):** Retry only HTTP `429` responses (up to 3 total attempts: 1 initial + 2 retries) and fail fast on `5xx` and network/timeout errors so callers decide retry policy. Parse `Retry-After` with a 1-second floor (never spin on `0`) and a 60-second maximum cap — if Spotify requests a longer wait, fail immediately with `RATE_LIMITED` (`ExitCode.API`, 3) without sleeping. Resolves U2 and U3.

### D17. `auth status` exit code and idempotent `auth logout`

- **Decided (2026-11-28):** `auth status` always exits `0` with a structured status (`valid`, `expired`, `corrupted` with `error: "TOKEN_CORRUPTED"`, or `not_logged_in`) so scripts can inspect auth state without trapping exit codes. `auth logout` is idempotent (exits `0` even when already logged out) and deletes only `tokens.json`, preserving Client Config (`config.json`).

### D18. OAuth callback validation, browser fallback, and `--no-browser` contract

- **Decided (2026-11-28):** `auth login --no-browser` requires pasting the full redirected callback URL so CSRF `state` is always validated alongside `code` and `error`. In local-server mode, if OS browser launch fails, keep the callback server running so the user can open the `stderr` authorize URL manually; if port `8888` is already bound (`EADDRINUSE`), fail immediately with `OAUTH_FAILED` (`ExitCode.AUTH`, 2) suggesting `--no-browser`.

### D19. 16 OAuth scopes and dedicated `OAUTH_FAILED` error code

- **Decided (2026-11-28):** Request the existing 15 OAuth scopes plus `user-read-playback-position` (16 total) to support podcast episode and audiobook resume positions (D2). Add `ErrorCode.OAUTH_FAILED` (`ExitCode.AUTH`, 2) for OAuth callback errors, CSRF state mismatch, timeout, port conflicts, and token-exchange failures instead of overloading `NOT_LOGGED_IN`.

### D20. Persist Client Config only after OAuth token exchange succeeds

- **Decided (2026-11-28):** `auth login` persists `Client Config` (`~/.spotify-cli/config.json`) alongside `Auth Session` only after OAuth token exchange succeeds. A failed login attempt (port conflict, OAuth denial, CSRF mismatch, timeout, or exchange failure) never writes or overwrites an existing `Client Config`, protecting active sessions from broken refreshes after a mistyped `--client-id` (D11, I6).

### D21. Independent proactive and reactive 401 token refresh

- **Decided (2026-11-28):** Proactive 60-second expiry refresh and reactive HTTP `401` refresh-and-retry operate independently within a single authenticated API request (allowing up to 2 refreshes in one request: proactive refresh before the first call, plus one reactive refresh-and-retry if Spotify still returns `401`), enabling recovery from transient Spotify token-propagation glitches while keeping reactive retries strictly bounded to one attempt (D11, D15).

### D22. Auth token refresh Terminology

- **Decided (2026-11-28):** Add **refresh session** to Terminology → Verbs covering proactive (within 60s of expiry) and reactive (once on HTTP `401`) token refresh with atomic persistence and omitted `refresh_token`/`scope` preservation (D11, D15, D21). Retain `completeRefresh` as the pure exchange-completion verb in `src/auth/verbs.ts`.

### D23. HTTP resilience Terminology

- **Decided (2026-11-28):** Add HTTP resilience vocabulary to Terminology — Nouns: **Retry Plan** (`RetryPlan`) and **HTTP Response Outcome** (`HttpResponseOutcome`); Verbs: **send API request**, **plan rate limit retry** (`planRateLimitRetry`), and **classify response** (`classifyResponse`) (D9, D13, D16, I5). Retain `api-request` as the harness domain command name.

### D24. Canonical `player` command group with top-level playback shortcuts

- **Decided (2026-11-28):** Register all playback commands under both the canonical `player <subcommand>` group (`player now`, `player play`, `player pause`, `player next`, `player prev`, `player seek`, `player volume`, `player shuffle`, `player repeat`, `player queue`, `player queue add`, `player devices`, `player transfer`, `player recent`) and their ergonomic top-level shortcuts (`now`, `play`, ..., `recent`), with `player state` exposed under `player` only (D3, D6).

### D25. `play` input resolution, `--type` default, and context auto-routing

- **Decided (2026-11-28):** In `play <input>`, bare 22-character IDs and natural-language queries default to searching/playing `track`, overridable via `--type track|album|artist|playlist|show|episode`. Container types (`album`, `playlist`, `artist`, `show`) auto-route to Spotify's `context_uri`, while single playable items (`track`, `episode`) route to `uris`. Combining `--uri`/positional target with `--context` fails client-side with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` (D7, D10, I3). Resolves U4.

### D26. Playback episode parity and `additional_types`

- **Decided (2026-11-28):** `queue add` accepts both `track` and `episode` (via URI, share URL, bare ID as `track`, or query with optional `--type track|episode`) and rejects incompatible types (`album`, `playlist`, `artist`, `show`, `audiobook`) client-side with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` (I3). `GET /me/player` and `GET /me/player/currently-playing` always pass `additional_types=track,episode` so podcast episodes and ads are modeled without crashing (D2, I2).

### D27. Consistent playback mutation enrichment

- **Decided (2026-11-28):** `play <target>` returns `{ status: "playing", uri?, items?, searched? }` (bare `play` resume remains `{ status: "playing" }`), and `queue add <target>` always returns `{ status: "added_to_queue", uri, items?, searched? }` across URIs, share URLs, bare IDs, and search queries alike, using best-effort metadata enrichment so enrichment failures never fail an already-succeeded playback mutation (D10, D12, I8).

### D28. Idle, paused, episode, and ad playback output contract

- **Decided (2026-11-28):** Both `player state` and `now` exit `0` with `{ status: "not_playing" }` when Spotify returns HTTP `204`. When playback is active, both JSON and `--text` expose playing/paused status, item type (`track`, `episode`, `ad`, or `unknown`), title + artist/show, and progress/duration, with `player state` additionally exposing device (`id`, `name`, `type`, `volume_percent`, `is_active`, `is_restricted`), `shuffle_state`, and `repeat_state` (D1, D2, I1, I2).

### D29. Dedicated `NO_ACTIVE_DEVICE` and `PREMIUM_REQUIRED` error codes

- **Decided (2026-11-28):** Add `ErrorCode.NO_ACTIVE_DEVICE` and `ErrorCode.PREMIUM_REQUIRED` (`ExitCode.API`, 3) when Spotify returns `error.reason === "NO_ACTIVE_DEVICE"` (HTTP `404`) or `error.reason === "PREMIUM_REQUIRED"` (HTTP `403`), surfacing Spotify's error message while preserving `NOT_FOUND` and `FORBIDDEN` for other `404`/`403` responses (D9, D13).

### D30. Strict client-side playback argument and flag validation

- **Decided (2026-11-28):** Validate playback inputs strictly client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` before calling Spotify: strict base-10 integer parsing on all numeric args/flags (rejecting floats and trailing characters), `seek >= 0`, `volume 0..100`, `play --offset >= 0` and `--position >= 0` (rejecting `--offset` on bare resume with no target), `recent --limit 1..50` and rejecting simultaneous `--after` and `--before`, and honoring `--play=true|false` on `transfer` while rejecting invalid `--play=` values (D13, I7).

### D31. Playback domain Terminology

- **Decided (2026-11-29):** Add playback domain vocabulary to Terminology — Nouns: **Currently Playing** (`CurrentlyPlaying`, snapshot for `now` omitting `device`, `shuffle_state`, and `repeat_state`), **Playable Item** (`PlayableItem`, the `Track | Episode` union returned by playback endpoints, distinct from `Playlist Item`), and **Playback Context** (`PlaybackContext`, active container `{ type, uri }` on `Playback State`, `Currently Playing`, and `Play History`); Verb: **classify playback error** (`classifyPlaybackError`, kept separate from HTTP-level `classify response` in D23 so playback error reasons stay inside `src/playback/`) (D2, D23, D25, D26, D28, D29).

### D32. Raw 1-based playlist slot indexing and unavailable/local slots

- **Decided (2026-11-29):** `playlist items` and `playlist remove --index` count raw 1-based Spotify slots so displayed item numbers always match `--index`. Unavailable (`item: null`) slots are modeled explicitly as `PlaylistItem.entry = { kind: "unavailable" }` (rendered as `(unavailable)` in `--text`) and local tracks (`is_local: true`) are rendered cleanly without crashing. Selecting an unavailable or local slot via `--index` (which has no removable Spotify URI) fails with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` (D2, D5, D39, I2). Resolves U5.

### D33. Playlist episode parity and `additional_types`

- **Decided (2026-11-29):** `GET /playlists/{id}` and `GET /playlists/{id}/items` always pass `additional_types=track,episode` so podcast episodes are returned as typed `Episode` items rather than `null`. `playlist add`, `playlist remove`, and `playlist replace` accept both `track` and `episode` URIs/share URLs, default bare 22-character IDs and search queries to `track` with optional `--type track|episode`, and reject incompatible types (`album`, `playlist`, `artist`, `show`, `audiobook`) client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` (D2, D7, D10, D26, I2, I3).

### D34. Safe target playlist resolution (reads vs. mutations)

- **Decided (2026-11-29):** Playlist read commands (`playlist <target>`, `playlist items <target>`) accept playlist URIs (including legacy `spotify:user:<user>:playlist:<id>`), `open.spotify.com` share URLs, 22-character bare IDs, and search-then-act queries (`type=playlist`, reporting `searched` when resolved and failing with `NOT_FOUND` on 0 matches). Playlist mutating commands (`playlist add`, `playlist remove`, `playlist replace`, `playlist update`) require an explicit playlist URI, legacy playlist URI, share URL, or 22-character bare ID and reject raw search queries or non-playlist URIs client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` to prevent accidental mutation of the wrong playlist (D7, D10, I3).

### D35. `playlist replace` 100-URI chunking and `--clear`

- **Decided (2026-11-29):** `playlist replace` replaces `>100` items by sending `PUT /playlists/{id}/items` with the first 100 URIs followed by sequential `POST /playlists/{id}/items` chunks of up to 100 URIs, preserving exact item order and returning the final `snapshot_id`. `playlist replace <id> --clear` (mutually exclusive with item inputs) empties a playlist via `PUT /playlists/{id}/items` with `{ uris: [] }` (D3, D9, D12, I5).

### D36. Playlist item mutation chunking and `remove` match/index rules

- **Decided (2026-11-29):** `playlist add` with `--position <n>` rejects negative or non-integer positions client-side and advances `position += chunk.length` for each subsequent 100-URI chunk so insertion order is preserved. `playlist remove` matches `--match` case-insensitively across track name, artist names, episode name, and show name (skipping unavailable slots), fails with `NOT_FOUND` (`ExitCode.API`, 3) when a `--match` filter matches 0 items, validates `--index` strictly as positive 1-based integers within playlist length (`ExitCode.ARGS`, 1), and sends deduplicated URIs in 100-URI `DELETE /playlists/{id}/items` chunks (`{ items: [{ uri }] }`) returning the final `snapshot_id` (D7, D9, D12, D32, D33, I5).

### D37. `playlist create` and `playlist update` flag rules

- **Decided (2026-11-29):** `playlist create <name>` supports `--description <text>`, `--public|--private` (mutually exclusive), and `--collaborative`. `playlist update <id>` requires at least one of `--name`, `--description`, `--public|--private`, or `--collaborative|--no-collaborative` (mutually exclusive pairs). Both reject combining `--public` and `--collaborative` client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` because Spotify requires collaborative playlists to be private; `playlist rename` is dropped (D4, D13, I7).

### D38. Strict client-side playlist pagination and batch-input validation

- **Decided (2026-11-29):** Validate playlist query and batch inputs strictly client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` before calling Spotify: strict base-10 integer parsing on `--limit`, `--offset`, `--position`, and `--index`; `playlist list --limit 1..50`; `playlist items --limit 1..100`; `--offset >= 0`; unreadable or missing `--uris-file` fails with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT`; and an empty effective item list (after trimming whitespace and skipping blank lines and `#` comments) fails with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` (D10, D13, I7).

### D39. Playlists domain Terminology

- **Decided (2026-11-29):** Add playlist domain vocabulary to Terminology — Nouns: **Playlist Summary** (`PlaylistSummary`, trimmed `Playlist` projection returned by `list playlists` omitting `followers`, distinct from full `Playlist` and enrichment `Item Summary`) and **Playlist Item Entry** (`PlaylistItemEntry`, the 4-variant discriminated union `{ kind: "track" | "episode" | "local" | "unavailable" }` carried in `PlaylistItem.entry`, distinct from playback's `Playable Item`) (D2, D6, D32, D33).

### D40. `show`, `episode`, and `audiobook` command parity

- **Decided (2026-11-29):** Provide full catalog and library parity for non-music audio entities: `show` (`show <target>`, `show episodes <target>`, `show saved`, `show save`, `show remove`), `episode` (`episode <target>`, `episode saved`, `episode save`, `episode remove`), and `audiobook` (`audiobook <target>`, `audiobook chapters <target>`, `audiobook saved`, `audiobook save`, `audiobook remove`), and include `audiobook` in `search --type` alongside `track,album,artist,playlist,show,episode` (D2, D3, D6). Resolves U6.

### D41. `artist` and `user` command groups with top-level shortcuts

- **Decided (2026-11-29):** Add canonical `artist` (`artist <target>`, `artist albums <target>`, `artist follow`, `artist unfollow`, `artist following`) and `user` (`user me`, `user top <artists|tracks>`) command groups while keeping top-level `me`, `top`, `follow`, `unfollow`, and `following` as ergonomic shortcuts (D4, D6, D24). Omit Spotify's removed Feb 2026 dev-mode `/artists/{id}/top-tracks` and `/artists/{id}/related-artists` endpoints (D3).

### D42. Search-then-act on catalog read lookups

- **Decided (2026-11-29):** All catalog read lookups (`track`, `album`, `album tracks`, `artist`, `artist albums`, `show`, `show episodes`, `episode`, `audiobook`, `audiobook chapters`) accept a Spotify URI, `open.spotify.com` share URL, 22-character base-62 ID, or search-then-act query (reporting `searched` when resolved by query and failing with `NOT_FOUND` on 0 matches), and reject incompatible URI types client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT` (D7, D10, D34, I3).

### D43. Unified library & follow mutation contract and 40-URI chunking

- **Decided (2026-11-29):** Library and follow mutations (`track|album|show|episode|audiobook save|remove`, `artist follow|unfollow`, and top-level `follow`/`unfollow`) accept positional inputs, `--uris-file <path>`, and stdin `-` (ignoring blank lines and `#` comments; failing with `ExitCode.ARGS` 1 on missing/unreadable files or empty effective inputs), resolve URIs, share URLs, 22-character IDs, and search-then-act queries while rejecting incompatible URI types client-side (`I3`), deduplicate resolved URIs preserving first-seen order, send sequential `PUT`/`DELETE /me/library?uris=...` requests chunked at 40 URIs (`I5`), perform best-effort metadata enrichment (`I8`), and emit `{ status: "saved" | "removed" | "followed" | "unfollowed", uris, ids, items?, searched? }` (D3, D7, D9, D10, D12, D13, I3, I5, I7, I8).

### D44. Strict catalog, search, user, and deprecated endpoint validation

- **Decided (2026-11-29):** Validate catalog, search, user, and deprecated endpoint inputs strictly client-side with `ExitCode.ARGS` (1) and `ErrorCode.INVALID_ARGUMENT`: strict base-10 integer parsing on `--limit` and `--offset`; `1..50` on `search`, `saved`, `album tracks`, `artist albums`, `show episodes`, `audiobook chapters`, `top`, and `following`; `1..100` on `track recommendations --limit`; `--offset >= 0`; `search --type` limited to comma-separated values from `track,album,artist,playlist,show,episode,audiobook` (defaulting to `track`) while dropping Spotify `null` search slots cleanly (`I2`); `artist albums --include-groups` limited to `album,single,appears_on,compilation`; `top <artists|tracks> --time-range` accepting both `short|medium|long` and `short_term|medium_term|long_term` (normalized to Spotify's `*_term` values); `track find --title <title> --artist <artist>` requiring non-empty trimmed flags and returning a normalized `Track` or `NOT_FOUND`; and `track features` / `track recommendations` validating target/seed presence client-side and translating Spotify `403`/`404` into `ErrorCode.DEPRECATED` (`ExitCode.API`, 3) (D3, D5, D13, I2, I7).

### D45. Catalog & Library domain Terminology

- **Decided (2026-11-29):** Add catalog & library domain vocabulary to Terminology — Nouns: **Chapter** (`Chapter`, an ordered chapter of an Audiobook returned by `audiobook chapters`), **Search Results** (`SearchResults`, typed multi-bucket results from `search` with Spotify `null` slots removed), **Audio Features** (`AudioFeatures`, deprecated track analysis record from `track features`), and **Recommendations** (`Recommendations`, deprecated seed-based track list from `track recommendations`) (D2, D3, D5, D40, D44).

### D46. Catalog & Library projections, library wrapper, and read verbs Terminology

- **Decided (2026-11-30):** Add Catalog & Library entity projections, library wrapper, and read verbs to Terminology — Nouns: **Saved Item** (`SavedItem<T>`), **Album Track** (`AlbumTrack`, dropping the `Catalog` prefix), and **Artist Album** (`ArtistAlbum`, dropping the `Catalog` prefix); Verbs: **list album tracks / list artist albums / list show episodes / list audiobook chapters**, **get user profile**, and **get audio features / get recommendations** (D2, D3, D5, D6, D40, D41, D42, D44, D45).

### D47. Pure `--no-cache` bypass, `cache status`, and passive read population

- **Decided (2026-11-30):** Global `--no-cache` (supporting `--no-cache[=true|false]` with strict validation per D13/I7) is a pure bypass that skips both reading and writing `~/.spotify-cli/cache.json` (zero cache disk I/O). Expose `cache status` alongside `cache clear` (exiting `0` with structured status, entry count, max size, TTL, and path, mirroring `auth status`). Direct single-item reads (`track`, `track find`, `album`, `artist`, `show`, `episode`, `audiobook`, `playlist`, plus `playlist create`/`update`) always hit Spotify live and passively populate the Metadata Cache with their `ItemSummary` alongside search-then-act and mutation enrichment so subsequent mutations hit a warm cache without extra API calls (D6, D8, D12, I4, I8).

### D48. Metadata Cache v2 schema, corruption recovery, fixed 30-day TTL, and idempotent `cache clear`

- **Decided (2026-11-30):** Persist `~/.spotify-cli/cache.json` as `version: 2` keyed by `<type>:<id>` with `{ summary, cachedAt, accessedAt }` validated via Zod on load (D5, D8). Cache hits update `accessedAt` (sliding LRU) while keeping `cachedAt` fixed so entries expire exactly 30 days after being fetched from Spotify (I4). On corrupt JSON or unsupported versions, reads and enrichment degrade cleanly to an empty cache (next atomic `0o600` flush rewrites v2) while `cache status` reports `status: "corrupted"`. Disk flush failures are swallowed best-effort so mutations and reads never fail due to cache write errors (I8). `cache clear` is idempotent (exits `0` with `{ status: "cleared", cleared_entries }` even when missing or corrupt, reporting `0` when missing/corrupt) and fails with `ExitCode.API` (3) / `ErrorCode.API_ERROR` only if deleting an existing file fails at the OS level (D1, D8, D12, D17).

### D49. Metadata Cache domain Terminology

- **Decided (2026-11-30):** Add Metadata Cache vocabulary to Terminology — Nouns: **Cache Entry** (`CacheEntry`, stored `{ summary, cachedAt, accessedAt }` record) and **Cache Status** *(derived)* (`CacheStatus`, `{ status: "ready" | "empty" | "corrupted", entries, expired_entries, max_entries, ttl_days, path }`); Verb: **check cache status** (`cache status`) alongside existing **clear cache** (`cache clear`) (D8, D47, D48).

### D50. Metadata Cache key and entry verbs Terminology

- **Decided (2026-11-30):** Add **Cache Key** *(derived)* (`CacheKey` / `cacheKey` in `src/cache/queries.ts`) to Terminology → Nouns, and add **get cache entry / put cache entry** (`getCacheEntry`, `putCacheEntry`, `putCacheEntries` in `src/cache/verbs.ts`) to Terminology → Verbs, aligning `getCacheEntry` with harness `cache-get` and `putCacheEntry`/`putCacheEntries` with harness `cache-put` (D8, D48, D49, I4).

## Undecided Questions

*(None — all open questions are resolved.)*

### Resolved questions

Pointers only, so an old reference to a U# still leads somewhere. The decision says what was decided.

| # | Resolved by |
|---|---|
| U1 | [D15](#d15-atomic-rename-token-persistence-for-concurrent-refresh) |
| U2 | [D16](#d16-http-429-only-retry-policy-with-60s-retry-after-cap) |
| U3 | [D16](#d16-http-429-only-retry-policy-with-60s-retry-after-cap) |
| U4 | [D25](#d25-play-input-resolution---type-default-and-context-auto-routing) |
| U5 | [D32](#d32-raw-1-based-playlist-slot-indexing-and-unavailablelocal-slots) |
| U6 | [D40](#d40-show-episode-and-audiobook-command-parity) |
