# spotify-cli Requirements

What is true however spotify-cli is used: terminology, rules, invariants (I#), decisions (D#) and open questions (U#).
One numbering covers every journey; a new decision, question or invariant takes the next number, whichever journey
raised it. Everything here says what's true now; git keeps how it got there (`git log --grep D7`). Ids never move: a
number is never reused, a resolved question points to its decision under [Resolved questions](#resolved-questions),
and a withdrawn decision keeps its heading as one line.

What each journey's users can do and see is in its acceptance criteria, which cite these rules:

<!-- One line per journey, added by /dd-journey:
- **<Journey>:** <who, from where to where> ([acceptance criteria](docs/journeys/<journey>/acceptance-criteria.md)).
-->

## Sources

Where the context came from: briefs, documents, designs, tickets, code, people. Re-read them before deciding
something they cover.

- [Codebase](src/): existing Bun/TypeScript CLI implementation (`v0.5.0`, 43 commands, PKCE auth, API client, resolver, LRU cache, formatters, Zod schemas, tests), audited 2026-11-28.
- [README](README.md) & [CHANGELOG](CHANGELOG.md): project overview, install instructions, known limitations, and release history (`v0.1.0`–`v0.5.0`), audited 2026-11-28.
- [Docs site](docs/): VitePress GitHub Pages site (`docs/commands.md`, `docs/guide/getting-started.md`, `docs/_api-index.md`, `docs/releases.md`, `docs/.vitepress/`), audited 2026-11-28.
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
- **Playlist Item:** an ordered slot in a playlist referencing a Track, Episode, or unavailable (`null`) entry (D2, D6, U5).
- **Show / Episode / Audiobook:** non-music audio catalog entities exposed by the Spotify Web API (D2, U6).
- **Device:** a Spotify Connect playback target (desktop, mobile, speaker, web player) (D2, D6).
- **Playback State:** the active playback session — device, playing/paused status, progress, shuffle, repeat, context, and currently playing item (D2, D3, D6).
- **Queue:** the currently playing item and upcoming items queued for playback (D2, D6).
- **Play History:** recently played items with timestamps and playback contexts (D2, D6).
- **User Profile:** the authenticated Spotify user's account profile (D2, D6).
- **Entity Reference** *(derived)*: a parsed CLI input classified as a Spotify URI, `open.spotify.com` share URL, 22-character base-62 ID, or search query (D7, D10).
- **Resolved Match** *(derived)*: the top catalog match returned by search-then-act for a query, reported in `searched` alongside the resolved item (D7, D10, D12).
- **Item Summary:** normalized human/agent-readable metadata (`type`, `id`, `name`, and `artist`/`album` where applicable) cached locally and used to enrich mutation outputs (D5, D8, D12).
- **Auth Session:** stored OAuth 2.0 PKCE token set (`access_token`, `refresh_token`, `expires_at` in Unix ms, `scope` as `string[]`) persisted at `~/.spotify-cli/tokens.json` (D11, D12).
- **Auth Status** *(derived)*: `valid`, `expired`, `corrupted`, or `not_logged_in`, computed from the stored Auth Session and the Clock (D11, D12).
- **Client Config:** persisted Spotify app Client ID at `~/.spotify-cli/config.json`, overridden by `--client-id` or `SPOTIFY_CLIENT_ID` (D11).
- **Metadata Cache:** file-backed LRU store at `~/.spotify-cli/cache.json` (max 500 entries, `<type>:<id>` key, 24h TTL) holding Item Summaries (D8).

### Verbs

- **login / logout / check auth status:** authenticate via PKCE (local callback or `--no-browser` paste), delete stored tokens, or inspect Auth Status (D6, D11).
- **play / pause / skip next / skip prev / seek / set volume / set shuffle / set repeat / transfer / get state / get now / list devices / get recent:** control and inspect active Spotify playback and devices (D3, D6).
- **list queue / add to queue:** inspect upcoming queue items or append an item to the playback queue (D6, D10, D12).
- **search / find track:** search the Spotify catalog by query and type, or look up an exact track by title and artist (D2, D6).
- **get item / list saved / save / remove / follow / unfollow / list following / list top:** inspect catalog entities (track, album, artist, show, episode, audiobook) and manage the user's saved library and followed artists (D2, D3, D6, D10).
- **get playlist / list playlists / list playlist items / add playlist items / remove playlist items / replace playlist items / create playlist / update playlist:** read, curate, and update playlists (D3, D6, D10).
- **clear cache:** purge the local Metadata Cache (D8).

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
- Commands are organized into canonical resource groups (`auth`, `player`, `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`, `user`, `search`, `cache`) with ergonomic top-level playback shortcuts (`now`, `play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`, `queue`, `devices`, `transfer`, `recent`) (D4, D6).
- CLI flag parsing declares boolean flags explicitly so they never consume following positional arguments, handles `--text=false` accurately, rejects non-integer numeric inputs and negative offsets/positions, and supports `-h` alongside `--help` on all subcommands (D13, I7).
- Errors are written to `stderr` with typed `ErrorCode`s and deterministic exit codes (`0` success, `1` args, `2` auth, `3` API, `4` network), while operational notices (`waiting_for_login`, `rate_limited`) are emitted to `stderr` without an `Error:` prefix in `--text` mode (D9, D13).

### Auth & Token Lifecycle
- `auth login` runs OAuth 2.0 PKCE without a client secret, resolving the Client ID in order `--client-id` → `SPOTIFY_CLIENT_ID` → `~/.spotify-cli/config.json`, printing the authorize URL immediately to `stderr`, launching the OS browser (using `cmd /c start` on Windows), and keeping the local callback server alive across stray requests until valid callback or timeout (D11).
- `auth login --no-browser` skips launching a browser/local server and accepts a pasted callback redirect URL from `stdin` for headless and SSH environments (D11).
- `auth status` reports `valid`, `expired`, `corrupted`, or `not_logged_in`, surfacing `TOKEN_CORRUPTED` distinctly rather than collapsing corrupt token files into `not_logged_in` (D11, I6).
- Both `auth login` and `auth status` emit `scope` as `string[]` and `expires_at` in Unix milliseconds (D12, I9).
- Expired tokens are refreshed proactively within 60 seconds of expiry and reactively once on HTTP `401`, preserving existing `scope` if Spotify omits it on refresh (D11, U1, I6).

### Input Identification, Search-then-Act & Enrichment
- Every entity reference accepts `spotify:<type>:<id>` URIs (including legacy `spotify:user:<user>:playlist:<id>`), `https://open.spotify.com/<type>/<id>` URLs, 22-character base-62 IDs, and search-then-act queries (D7, D10).
- Malformed URIs/URLs and incompatible URI types fail fast with `ExitCode.ARGS` (1) and `INVALID_ARGUMENT` before any API call; zero-match search-then-act queries fail fast with `NOT_FOUND` (`ExitCode.API`, 3) (D7, I3).
- All multi-item mutations (`playlist add/remove/replace`, library save/remove, artist follow/unfollow) accept positional arguments, `--uris-file <path>`, and stdin `-` (ignoring blank lines and `#` comments) (D10).
- Every item mutation enriches its output consistently (including `queue add` when passed a `spotify:` URI) using explicit action-specific output schemas and reports `searched` whenever a query was resolved (D5, D10, D12, I8).

### Playback, Catalog, Playlists & Library
- Playback commands cover active state (`player state`), currently playing (`now`), transport (`play`, `pause`, `next`, `prev`, `seek`, `volume`, `shuffle`, `repeat`), `queue` / `queue add`, `devices`, `transfer`, and `recent`, handling tracks, episodes, and ads without crashing (D2, D3, D6, U4, I2).
- Catalog and library commands provide maximum Spotify Web API parity across tracks, albums, artists, shows, episodes, and audiobooks, including `search`, `track find`, `artist` lookup, library save/remove/saved, and artist follow/unfollow/following (D2, D3, D6, U6).
- Deprecated commands (`track features`, `track recommendations`) remain available for extended-quota apps and translate `403`/`404` into `ErrorCode.DEPRECATED` (D3).
- Playlist commands (`playlist` get/list/items/add/remove/replace/create/update) align with Spotify's Feb 2026 `/items` contract, drop redundant `playlist rename`, and handle `null`/unavailable slots and episodes safely (D2, D3, D4, D6, U5, U6, I2).

### Caching & HTTP Resilience
- The local Metadata Cache at `~/.spotify-cli/cache.json` stores up to 500 LRU Item Summaries keyed by `<type>:<id>` with a 24-hour TTL, flushed at most once per command, bypassed via `--no-cache`, and purged via `cache clear` (D8, I4).
- All Spotify API responses are parsed at the integration boundary with Zod into typed domain nouns (D5, I2).
- Every HTTP request enforces a 15-second timeout, batch mutations automatically chunk to Spotify's limits (40 URIs for `/me/library`, 100 URIs for `/playlists/{id}/items`), and HTTP `429` retries up to 3 attempts with a capped `Retry-After` and no sleep after the final failed attempt (D9, U2, U3, I5).

## Non-Functional Requirements

- **Security & Privacy:** Auth tokens, client config, and cache files are stored in `~/.spotify-cli/` (`0o700`) via atomic writes with `0o600` permissions; committed fixtures and tests contain zero personal PII and never touch the user's real `~/.spotify-cli/` directory (D8, D11, D14, I4, I6, I10).
- **Platforms & Distribution:** Ship standalone compiled Bun binaries with zero runtime dependencies for 5 targets (`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`), publish updates to the Homebrew tap, derive `VERSION` from `package.json`, and include an MIT `LICENSE` file in the repository root (D14).
- **Documentation & API Reference:** Every exported function, type, and interface carries TSDoc comments; TypeDoc excludes `*.test.ts` and test fixtures; CLI `--help` usage strings and the VitePress docs site stay aligned with actual commands, flags, exit codes, and error codes (D1, D14).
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
| I4 | Cached metadata entries are always namespaced by `<type>:<id>`, expire after 24 hours, are stored with `0o600` permissions, and are never returned when `--no-cache` is passed. | D8 | Decided |
| I5 | Every HTTP call has a bounded timeout, batch mutations never exceed Spotify's per-request URI limit (40 for `/me/library`, 100 for `/playlists/{id}/items`), and `429` retry never sleeps after the final failed attempt. | D9 | Decided |
| I6 | Token and config files are written atomically with `0o600` permissions (inside a `0o700` directory); a corrupted token file is never misreported as `not_logged_in`, and token refresh never wipes existing scopes when Spotify omits `scope`. | D11 | Decided |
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

- **Decided (2026-11-28):** Maintain `~/.spotify-cli/cache.json` as a 500-entry LRU cache keyed by `<type>:<id>` with a 24-hour TTL, `0o600` file permissions (`0o700` dir), atomic writes flushed at most once per command, plus a global `--no-cache` flag and `cache clear` command.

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

## Undecided Questions

| # | Question | Meanwhile |
|---|---|---|
| U1 | **Auth:** How should concurrent CLI processes coordinate when both detect an expired token and trigger refresh (lockfile vs last-write-wins)? | Atomic rename (last-write-wins); decide in `/dd-journey auth`. |
| U2 | **Auth / HTTP:** Should transient `5xx` or network failures be retried on idempotent `GET` requests, or only HTTP `429`? | Retry HTTP `429` only (D9); decide in `/dd-journey auth`. |
| U3 | **Auth / HTTP:** What maximum cap should apply to `Retry-After` on HTTP `429` before failing fast with `RATE_LIMITED`? | 60 seconds; decide in `/dd-journey auth`. |
| U4 | **Playback:** When `play <query>` uses search-then-act without an explicit type flag, what catalog type should it search (track default, or `--type`)? | Default to `track` unless `--type` is provided; decide in `/dd-journey playback`. |
| U5 | **Playlists:** When `playlist items` or `playlist remove --index` encounters `null`/unavailable slots, should 1-based `--index` count raw Spotify slots or only playable items? | Count raw playlist slots so `--index` aligns with `playlist items`; decide in `/dd-journey playlists`. |
| U6 | **Catalog & Playlists:** Should `playlist add`/`remove`/`replace` and `queue add` accept `episode` URIs alongside `track` URIs, and what exact subcommands should `show`/`episode`/`audiobook` expose? | Allow both track and episode URIs in playlists/queue; mirror `track`/`album` subcommands for `show`/`episode`/`audiobook`; decide in `/dd-journey playlists` & `/dd-journey catalog-library`. |

### Resolved questions

Pointers only, so an old reference to a U# still leads somewhere. The decision says what was decided.

| # | Resolved by |
|---|---|
