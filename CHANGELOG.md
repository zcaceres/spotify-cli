# Changelog

All notable changes to this project will be documented in this file.

## [1.0.1] - 2026-12-04

### Fixed
- Skipped Spotify's unavailable/deleted null-field entity stubs (`id: null`, `uri: null`, `name: null`, matching `type`) in saved library pages (`track`/`album`/`show`/`episode`/`audiobook saved`) and `show episodes` instead of failing the page with `API_ERROR`, while still rejecting malformed or wrong-type payloads.

## [1.0.0] - 2026-12-04

### Breaking Changes
- **Feb 2026 Spotify Web API contract:** Renamed `playlist tracks` to `playlist items`, removed redundant `playlist rename` (use `playlist update --name`), and migrated playlist mutations to `/playlists/{id}/items` (`POST`, `PUT`, `DELETE` with `{ items: [{ uri }] }`) and library mutations to `/me/library`.
- **Normalized saved library items:** `<type> saved` commands now return `SavedItem<T>` entries with a uniform `item` field (replacing per-type `track`/`album` wrapper keys) and optional `added_at`.
- **Metadata Cache v2:** Upgraded `~/.spotify-cli/cache.json` to schema `version: 2` keyed by `<type>:<id>` with a fixed 30-day TTL and 500-entry sliding LRU (legacy v1 cache files degrade cleanly to empty and rebuild automatically).
- **Auth output shape:** `auth login` and `auth status` now emit `scope` as `string[]` and `expires_at` in Unix milliseconds across JSON and `--text`.

### Added
- **Full Spotify catalog & library parity (81 commands across 12 groups):** Added `artist` (`artist`, `artist albums`, `artist follow/unfollow/following`), `show` (`show`, `show episodes`, `show saved/save/remove`), `episode` (`episode`, `episode saved/save/remove`), `audiobook` (`audiobook`, `audiobook chapters`, `audiobook saved/save/remove`), `user` (`user me`, `user top`), `player state`, canonical `player <subcommand>` aliases, `playlist replace` (with `--clear`), `cache status`, `cache clear`, and top-level shortcuts (`me`, `top`, `follow`, `unfollow`, `following`).
- **Global `--no-cache[=true|false]`:** Pure zero-I/O cache bypass honored across all commands, alongside passive cache warming on direct single-item reads and search-then-act queries.
- **Unified entity resolution & batch inputs:** Every entity reference now accepts `spotify:` URIs (including legacy `spotify:user:<user>:playlist:<id>`), `https://open.spotify.com/...` share URLs, 22-character IDs, and search-then-act queries; all multi-item mutations support `--uris-file` and stdin `-` with automatic 100-URI (playlist) and 40-URI (library) chunking.
- **Headless auth & resilience:** Added `auth login --no-browser` (paste full redirect URL for CSRF `state` verification), 16 OAuth scopes (including `user-read-playback-position`), reactive `401` single refresh-and-retry, 15s request timeout, bounded `429`-only retries (3 attempts, 1s floor, 60s cap), and dedicated `NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED`, `OAUTH_FAILED`, `TOKEN_CORRUPTED`, and `DEPRECATED` error codes.
- **Packaging & quality gates:** Added MIT `LICENSE`, fixture privacy regression tests, fixture validator exit codes, full CI pipeline (`lint`, `typecheck`, `bun test`, harness scenarios, `validate:fixtures`, `docs:build`), and zero-warning TypeDoc + VitePress API docs.

### Fixed
- Skipped Spotify leading `null` search slots (using `limit: 10`) and unavailable/local playlist slots without crashing or shifting 1-based positions.
- Enforced strict client-side flag/integer validation (`--flag=false` handling, rejecting dangling non-boolean flags, floats, and negative offsets) and atomic `0o600`/`0o700` file writes with temp-file cleanup on failure.
- Hardened HTTP `2xx` JSON body error handling, playlist stdin error mapping, malformed `/search` `API_ERROR` propagation, and `--text` field parity across all commands.

### Security
- Upgraded `zod` to `^4.6.6` (resolving Dependabot alert `#1`).
- Scrubbed personal PII from `fixtures/` and git history, and isolated all tests from `~/.spotify-cli/`.

## [0.5.0] - 2026-05-04

### Added
- `track find --title <title> --artist <artist>` — exact-match track resolver. Builds Spotify's `track:"X" artist:"Y"` filter and returns the top match (same shape as `spotify track <id>`). Exits with `NOT_FOUND` (code 3) when nothing matches, instead of returning the personalized best-guess that `spotify search` would surface.
- `playlist add` and `playlist remove` accept `--uris-file <path>` (one URI/ID/query per line; blank lines and `#` comments allowed) and read URIs from stdin when `-` is passed as a positional. Positional, file, and stdin sources concatenate. Eliminates shell-quoting hazards (zsh non-splitting unquoted vars, xargs choking on apostrophes in titles like `Don't Stop Believin'`) when driving the CLI from a list-in-a-file.

## [0.4.0] - 2026-05-03

### Added
- `playlist rename <id> <new_name>` — focused command for changing a playlist's name.
- `playlist update <id>` — update one or more details of a playlist via flags: `--name`, `--description` (pass `""` to clear), `--public`/`--private`, and `--collaborative`/`--no-collaborative`. At least one field flag is required; mutually-exclusive flag pairs error when both are given.

## [0.3.0] - 2026-03-20

### Added
- **`--text` flag** — pass `--text` to any command for human-readable plaintext output instead of JSON. Each command has a dedicated text formatter for polished output; a generic fallback handles any without one.
- Text formatters for all 35+ commands covering player, search, albums, tracks, playlists, user, and auth domains.
- Error output in text mode includes the error code: `Error: <message> [CODE]`.

### Fixed
- `--text` flag respects the `--` separator — literal `--text` positional args after `--` are no longer stripped.
- `--text=value` syntax is now recognized (previously silently ignored).

### Changed
- `textFormat` is now a required field on `CommandDef`, so new commands cannot be added without a text formatter.

## [0.2.1] - 2026-03-18

### Fixed
- Detail commands (`track`, `album`, `playlist`, `album tracks`, `playlist tracks`, `track features`) now accept full Spotify URIs — previously only bare IDs worked, and URIs caused a 400 error.
- `queue add` validates malformed `spotify:` URIs client-side instead of leaking API 400/500 errors.
- Flag parser correctly handles negative numbers with space syntax (e.g. `--limit -5` now errors instead of silently corrupting the query).
- `shuffle`, `repeat`, and `top` commands use `INVALID_ARGUMENT` error code when a value is provided but not valid (was `MISSING_ARGUMENT`).
- Unknown subcommands (e.g. `auth blah`) now return an error instead of silently showing subcommand help with exit 0.
- `--help` after the `--` separator is treated as a literal positional argument, not a help trigger.

## [0.2.0] - 2026-03-18

### Added
- **Search-then-act** — mutation commands (`track save`, `queue add`, `follow`, `playlist add`, etc.) now accept human-readable names in place of Spotify IDs. The CLI searches for the top match and acts on it, showing what was matched in the `searched` field.
- **Enriched output** — Spotify's mutation APIs return only opaque IDs. The CLI now resolves them to human/agent-readable metadata (track name, artist, album) in a new `items` field, while preserving the `ids` field for backward compatibility.
- **Metadata cache** — resolved metadata is cached to `~/.spotify-cli/cache.json` (LRU, max 500 entries) so repeated invocations skip extra API calls.
- Input identification heuristic: Spotify URIs and 22-char base-62 IDs are used directly; anything else triggers a search. Malformed `spotify:` URIs are rejected with an error.

### Changed
- Replaced batch API endpoints (`GET /tracks?ids=`, etc.) with individual fetches. Spotify removed batch endpoints for apps in development mode as of February 2026.

## [0.1.2] - 2026-03-18

### Fixed
- Auto-convert bare track IDs to `spotify:track:` URIs in `playlist add`, `playlist remove`, and `queue add`
- `playlist create` no longer sends empty string as description when `--description` is omitted
- Reject negative `--limit` and `--offset` values with proper error
- Volume and seek validation errors now use `INVALID_ARGUMENT` error code
- Invalid search `--type` values caught client-side with clear error message

### Added
- `--version` / `-V` flag outputs CLI version
- `play` command accepts positional URI argument (`spotify play spotify:track:X`)

## [0.1.1] - 2026-03-17

### Changed
- Replace hyphenated commands with subcommand style (e.g. `playlist add` instead of `playlist-add`)
- Add `--help` flag support for all commands

### Fixed
- Fix test failures on Linux by replacing `mock.module` with dependency injection
- Fix biome lint formatting in command registry
- CI compatibility with Node.js 24 GitHub Actions runners

### Added
- `/release` command for automated version bumps
- macOS quarantine (`xattr`) instructions in docs
- Logo, favicon, and OG social sharing image
- Platform icons on releases page
- Docs site live at https://spotify-cli.zach.dev

## [0.1.0] - 2026-03-15

### Added
- Initial release
- 40+ commands for playback, search, library, playlists, albums, and user profile
- OAuth 2.0 PKCE authentication (no client secret needed)
- Automatic token refresh
- JSON output to stdout, structured errors to stderr
- Cross-platform binaries (macOS arm64/x64, Linux x64/arm64, Windows x64)
- VitePress documentation site
- CI/CD with GitHub Actions (lint, typecheck, test, release, docs)
