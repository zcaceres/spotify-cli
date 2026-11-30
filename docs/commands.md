<Badge type="tip" text="COMMAND REFERENCE" />

# Command Reference

Control playback, search Spotify, and manage your library from the command line. Commands return JSON by default. Pass `--text` for plain text.

```sh
$ spotify <command> [options]
```

### `--text` flag <Badge type="info" text="GLOBAL" />

Add `--text` to any command for concise plain text. It works well for terminal checks and uses fewer agent tokens than JSON.

```sh
$ spotify now --text
Playing: Thunderstruck - AC/DC (The Razors Edge)
Progress: 42000 / 292000 ms

$ spotify devices --text
1. Living Room Speaker (Speaker, id=dev_speaker, volume=75%, active)
2. MacBook Pro (Computer, id=dev_macbook, volume=50%)

$ spotify volume 80 --text
Volume set to 80
```

The flag can appear anywhere in the command. Text errors include the error code:

```
Error: Unknown command: foo [UNKNOWN_COMMAND]
```

### `--no-cache` flag <Badge type="info" text="GLOBAL" />

Add `--no-cache` (or `--no-cache=true` / `--no-cache=false`) to any command to perform a pure zero-I/O bypass of the local metadata cache (`~/.spotify-cli/cache.json`), skipping both cache reads and cache writes. Invalid values (e.g. `--no-cache=bogus`) fail fast with exit code `1` (`INVALID_ARGUMENT`).

```sh
$ spotify track save spotify:track:4cOdK2wGLETKBW3PvgPWqT --no-cache
```

## Authentication <Badge type="tip" text="3 commands" />

Manage OAuth tokens and sessions. Auth data stays local (`~/.spotify-cli/tokens.json`, `0o600`).

### auth login <Badge type="info" text="AUTH" />

Sign in with OAuth 2.0 PKCE requesting all 16 scopes (including `user-read-playback-position`). Resolves Client ID in order `--client-id`, `SPOTIFY_CLIENT_ID`, then `~/.spotify-cli/config.json`.

```sh
$ spotify auth login [--client-id <id>] [--no-browser]
```

| Option | Type | Description |
|---|---|---|
| `--client-id` | `string` | Spotify Developer app client ID |
| `--no-browser` | `boolean` | Skip browser launch and local callback server; read full redirected callback URL from `stdin` |

**OUTPUT**

```json
{ "status": "logged_in", "expires_at": 1767607200000, "scope": ["user-read-playback-state", "user-modify-playback-state", "..."] }
```

### auth logout <Badge type="info" text="AUTH" />

Clear stored OAuth tokens from disk idempotently while preserving `~/.spotify-cli/config.json`.

```sh
$ spotify auth logout
```

**OUTPUT**

```json
{ "status": "logged_out" }
```

### auth status <Badge type="info" text="AUTH" />

Show token status (`valid`, `expired`, `corrupted`, or `not_logged_in`), expiry in Unix milliseconds, and OAuth scopes. Always exits `0`.

```sh
$ spotify auth status
```

**OUTPUT**

```json
{ "status": "valid", "expires_at": 1767607200000, "scope": ["user-read-playback-state", "user-modify-playback-state", "..."] }
```

## Player <Badge type="tip" text="15 commands" />

Control playback, manage the queue, and choose Spotify Connect devices. All playback commands are available both under the canonical `player <subcommand>` group (`spotify player state`, `spotify player now`, `spotify player play`, `spotify player queue add`, ...) and as top-level shortcuts (`spotify now`, `spotify play`, `spotify queue add`, ...). Most commands accept `--device`.

### player state <Badge type="info" text="PLAYER" />

Show full active playback state (device, shuffle, repeat, playing/paused status, track/episode/ad metadata, progress, and context), or `{"status":"not_playing"}` when idle.

```sh
$ spotify player state
```

### now <Badge type="info" text="PLAYER" />

Show the current track, episode, or ad and playback status (`{"status":"not_playing"}` when idle).

```sh
$ spotify now
```

```json
{
  "status": "playing",
  "is_playing": true,
  "currently_playing_type": "track",
  "progress_ms": 42000,
  "item": {
    "type": "track",
    "id": "4u7EnebtmKWzUH433cf5Qv",
    "uri": "spotify:track:4u7EnebtmKWzUH433cf5Qv",
    "name": "Bohemian Rhapsody",
    "artists": ["Queen"],
    "album": "A Night at the Opera",
    "duration_ms": 354320
  }
}
```

### play <Badge type="info" text="PLAYER" />

Start or resume playback across tracks, episodes, containers (`album`, `playlist`, `artist`, `show`), share URLs, bare IDs, or search queries (defaulting to `track`, overridable via `--type`).

```sh
$ spotify play [<target>] [--uri <uri>] [--context <uri>] [--type <type>] [--device <id>] [--offset <n>] [--position <ms>]
```

| Option | Type | Description |
|---|---|---|
| `--uri` | `string` | Spotify URI, share URL, bare ID, or query to play |
| `--context` | `string` | Container URI (`album`, `playlist`, `artist`, `show`) to play within |
| `--type` | `string` | Search/ID type (`track`, `album`, `artist`, `playlist`, `show`, `episode`; default `track`) |
| `--device` | `string` | Target device ID |
| `--offset` | `integer` | Zero-based track offset within context |
| `--position` | `integer` | Start position in milliseconds |

<div class="compact-grid">

### pause <Badge type="info" text="PLAYER" />

Pause playback on the active device.

```sh
$ spotify pause [--device <id>]
```

### next <Badge type="info" text="PLAYER" />

Skip to the next track in the queue.

```sh
$ spotify next [--device <id>]
```

### prev <Badge type="info" text="PLAYER" />

Skip to the previous track.

```sh
$ spotify prev [--device <id>]
```

### seek <Badge type="info" text="PLAYER" />

Seek to a position in the current track.

```sh
$ spotify seek <ms> [--device <id>]
```

| Option | Type | Description |
|---|---|---|
| `<ms>` | `integer` | Position in milliseconds (non-negative) |
| `--device` | `string` | Target device ID |

### volume <Badge type="info" text="PLAYER" />

Set playback volume (0–100).

```sh
$ spotify volume <0-100> [--device <id>]
```

| Option | Type | Description |
|---|---|---|
| `<0-100>` | `integer` | Volume level (0–100) |
| `--device` | `string` | Target device ID |

### shuffle <Badge type="info" text="PLAYER" />

Toggle shuffle mode on or off.

```sh
$ spotify shuffle <on|off> [--device <id>]
```

### repeat <Badge type="info" text="PLAYER" />

Set repeat mode: off, track, or context.

```sh
$ spotify repeat <off|track|context> [--device <id>]
```

</div>

### queue <Badge type="info" text="PLAYER" />

Show the current playback queue.

```sh
$ spotify queue
```

### queue add <Badge type="info" text="PLAYER" />

Add a track or podcast episode to the queue by Spotify URI, share URL, bare track ID, or search query (`--type track|episode`, default `track`). Rejects container URIs (`album`, `playlist`, `artist`, `show`, `audiobook`) client-side.

```sh
$ spotify queue add <uri|url|id|query> [--type track|episode] [--device <id>]
```

```sh
$ spotify queue add "bohemian rhapsody"
```

```json
{
  "status": "added_to_queue",
  "uri": "spotify:track:1BvDpRRJj7aYJfYUrxyH5N",
  "items": [
    { "type": "track", "id": "1BvDpRRJj7aYJfYUrxyH5N", "name": "Bohemian Rhapsody", "artist": "Queen", "album": "The Best Songs Of All Time" }
  ],
  "searched": [
    { "query": "bohemian rhapsody", "match": { "type": "track", "id": "1BvDpRRJj7aYJfYUrxyH5N", "name": "Bohemian Rhapsody", "artist": "Queen", "album": "The Best Songs Of All Time" } }
  ]
}
```

The `searched` field appears whenever search-then-act resolved a query; `items` is enriched consistently across URIs, share URLs, bare IDs, and queries alike (best-effort).

### devices <Badge type="info" text="PLAYER" />

List all available Spotify Connect devices.

```sh
$ spotify devices
```

### transfer <Badge type="info" text="PLAYER" />

Transfer playback to a different device.

```sh
$ spotify transfer <device_id> [--play[=true|false]]
```

| Option | Type | Description |
|---|---|---|
| `<device_id>` | `string` | Target device ID |
| `--play[=true\|false]` | `boolean` | Start playback on the new device (`--play` or `--play=true`), keep paused (`--play=false`), or omit to leave playback state unchanged |

### recent <Badge type="info" text="PLAYER" />

Recently played tracks with optional cursor-based pagination.

```sh
$ spotify recent [--limit <n>] [--after <timestamp>] [--before <timestamp>]
```

| Option | Type | Description |
|---|---|---|
| `--limit` | `integer` | Number of items to return |
| `--after` | `integer` | Return items after this Unix timestamp |
| `--before` | `integer` | Return items before this Unix timestamp |

## Search <Badge type="tip" text="1 command" />

Search Spotify for tracks, albums, artists, playlists, shows, episodes, or audiobooks.

### search <Badge type="info" text="SEARCH" />

Search Spotify. The default type is `track`. Drops Spotify `null` result slots cleanly.

```sh
$ spotify search <query> [--type <type>] [--limit <1-50>] [--offset <n>]
```

| Option | Type | Default | Description |
|---|---|---|---|
| `<query>` | `string` | | Search query (multiple words joined) |
| `--type` | `string` | `track` | Comma-separated types: `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook` |
| `--limit` | `integer` | | Number of results to return (`1`–`50`) |
| `--offset` | `integer` | | Result offset for pagination (`>= 0`) |

```sh
$ spotify search "Dune" --type track,audiobook --limit 3
```

```json
{
  "query": "Dune",
  "types": ["track", "audiobook"],
  "tracks": { "items": [], "total": 0, "limit": 3, "offset": 0 },
  "audiobooks": {
    "items": [
      { "id": "7iHfbu1YPACw6oZPAFJtqe", "uri": "spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe", "name": "Dune", "authors": ["Frank Herbert"], "total_chapters": 48 }
    ],
    "total": 1,
    "limit": 3,
    "offset": 0
  }
}
```

## Tracks <Badge type="tip" text="7 commands" />

Look up tracks, get audio features or recommendations, and manage saved tracks.

### track <Badge type="info" text="TRACKS" />

Get detailed track metadata. Accepts a Spotify track URI, share URL, 22-character ID, or search-then-act query (reports `searched` when resolved by query; rejects non-track URIs client-side).

```sh
$ spotify track <id|uri|url|query>
```

### track find <Badge type="info" text="TRACKS" />

Find a track by exact title and artist, then return its canonical track record. Unlike `spotify search`, this uses Spotify's unpersonalized `track:"X" artist:"Y"` filter. It returns the top match in the same normalized shape as `spotify track <id>`, or exits with `NOT_FOUND` (code 3).

```sh
$ spotify track find --title <title> --artist <artist>
```

| Option | Type | Description |
|---|---|---|
| `--title` | `string` | Exact track title (non-empty) |
| `--artist` | `string` | Exact artist name (non-empty) |

```sh
$ spotify track find --title "Believer" --artist "Imagine Dragons" | jq -r .uri
# spotify:track:1WxLYjSg7PzYoxrkQHLp83
```

Use `track find` when you know the title and artist and need a consistent URI.

### track features <Badge type="info" text="TRACKS" />

Get audio analysis features for a track. Accepts a Spotify track URI, share URL, ID, or search query.

```sh
$ spotify track features <id|uri|url|query>
```

::: warning Deprecated
Spotify removed access to the Audio Features API for most apps in November 2024. HTTP `403` and `404` responses return `ErrorCode.DEPRECATED` (exit code 3).
:::

```json
{
  "id": "57bgtoPSgt236HzfBOd8kj",
  "uri": "spotify:track:57bgtoPSgt236HzfBOd8kj",
  "danceability": 0.735,
  "energy": 0.578,
  "valence": 0.624,
  "tempo": 120.08,
  "loudness": -5.883,
  "key": 5,
  "mode": 1,
  "acousticness": 0.014,
  "instrumentalness": 0.0,
  "liveness": 0.12,
  "speechiness": 0.04,
  "duration_ms": 292000,
  "time_signature": 4
}
```

### track recommendations <Badge type="info" text="TRACKS" />

Get track recommendations based on seed tracks, artists, or genres. At least one seed type is required.

```sh
$ spotify track recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>]
```

| Option | Type | Description |
|---|---|---|
| `--seed-tracks` | `string` | Comma-separated track IDs |
| `--seed-artists` | `string` | Comma-separated artist IDs |
| `--seed-genres` | `string` | Comma-separated genre names |
| `--limit` | `integer` | Number of recommendations (`1`–`100`) |

::: warning Deprecated
Spotify removed access to the Recommendations API for most apps in November 2024. HTTP `403` and `404` responses return `ErrorCode.DEPRECATED` (exit code 3).
:::

<div class="compact-grid">

### track saved <Badge type="info" text="TRACKS" />

List saved tracks in your library (`--limit` 1–50, `--offset` >= 0).

```sh
$ spotify track saved [--limit <1-50>] [--offset <n>]
```

### track save <Badge type="info" text="TRACKS" />

Save tracks to your library via `/me/library` (automatically deduplicated and chunked at 40 URIs per request). Accepts positional IDs/URIs/URLs/queries, `--uris-file <path>`, and stdin `-`.

```sh
$ spotify track save [<id|uri|url|query>...] [--uris-file <path>] [-]
```

```sh
$ spotify track save "bohemian rhapsody"
```

```json
{
  "status": "saved",
  "uris": ["spotify:track:4uLU6hMCjMI75M1A2tKUQC"],
  "ids": ["4uLU6hMCjMI75M1A2tKUQC"],
  "items": [
    { "type": "track", "id": "4uLU6hMCjMI75M1A2tKUQC", "name": "Bohemian Rhapsody", "artist": "Queen", "album": "A Night at the Opera" }
  ],
  "searched": [
    { "query": "bohemian rhapsody", "match": { "type": "track", "id": "4uLU6hMCjMI75M1A2tKUQC", "name": "Bohemian Rhapsody", "artist": "Queen", "album": "A Night at the Opera" } }
  ]
}
```

`items` pairs Spotify URIs/IDs with track details (best-effort). `searched` appears only when an input was a search query.

### track remove <Badge type="info" text="TRACKS" />

Remove saved tracks via `/me/library` (automatically deduplicated and chunked at 40 URIs). Accepts positional inputs, `--uris-file <path>`, and stdin `-`.

```sh
$ spotify track remove [<id|uri|url|query>...] [--uris-file <path>] [-]
```

</div>

## Albums <Badge type="tip" text="5 commands" />

View albums and their tracks, and manage saved albums.

### album <Badge type="info" text="ALBUMS" />

Get album details and metadata. Accepts a Spotify album URI, share URL, 22-character ID, or search query.

```sh
$ spotify album <id|uri|url|query>
```

### album tracks <Badge type="info" text="ALBUMS" />

List tracks in an album (`--limit` 1–50, `--offset` >= 0). Accepts a Spotify album URI, share URL, ID, or search query.

```sh
$ spotify album tracks <id|uri|url|query> [--limit <1-50>] [--offset <n>]
```

<div class="compact-grid">

### album saved <Badge type="info" text="ALBUMS" />

List saved albums in your library (`--limit` 1–50, `--offset` >= 0).

```sh
$ spotify album saved [--limit <1-50>] [--offset <n>]
```

### album save <Badge type="info" text="ALBUMS" />

Save albums via `/me/library` (chunked at 40 URIs). Accepts positional inputs, `--uris-file <path>`, and stdin `-`.

```sh
$ spotify album save [<id|uri|url|query>...] [--uris-file <path>] [-]
```

### album remove <Badge type="info" text="ALBUMS" />

Remove saved albums via `/me/library` (chunked at 40 URIs). Accepts positional inputs, `--uris-file <path>`, and stdin `-`.

```sh
$ spotify album remove [<id|uri|url|query>...] [--uris-file <path>] [-]
```

</div>

## Artists <Badge type="tip" text="5 commands" />

Inspect artist profiles and discographies, and manage followed artists. Follow commands are also available as top-level shortcuts (`spotify follow`, `spotify unfollow`, `spotify following`).

### artist <Badge type="info" text="ARTISTS" />

Get artist details (genres, followers, popularity). Accepts a Spotify artist URI, share URL, ID, or search query.

```sh
$ spotify artist <id|uri|url|query>
```

### artist albums <Badge type="info" text="ARTISTS" />

List albums for an artist (`--limit` 1–50, `--offset` >= 0). Filter release types with `--include-groups`.

```sh
$ spotify artist albums <id|uri|url|query> [--include-groups album,single,appears_on,compilation] [--limit <1-50>] [--offset <n>]
```

| Option | Type | Description |
|---|---|---|
| `--include-groups` | `string` | Comma-separated filter: `album`, `single`, `appears_on`, `compilation` |
| `--limit` | `integer` | Number of albums (`1`–`50`) |
| `--offset` | `integer` | Result offset (`>= 0`) |

### artist following <Badge type="info" text="ARTISTS" />

List followed artists with cursor pagination (`--limit` 1–50). Also available as `spotify following`.

```sh
$ spotify artist following [--limit <1-50>] [--after <artist_id>]
```

<div class="compact-grid">

### artist follow <Badge type="info" text="ARTISTS" />

Follow artists via `/me/library` (chunked at 40 URIs). Accepts positional inputs, `--uris-file <path>`, and stdin `-`. Also available as `spotify follow`.

```sh
$ spotify artist follow [<id|uri|url|query>...] [--uris-file <path>] [-]
```

### artist unfollow <Badge type="info" text="ARTISTS" />

Unfollow artists via `/me/library` (chunked at 40 URIs). Accepts positional inputs, `--uris-file <path>`, and stdin `-`. Also available as `spotify unfollow`.

```sh
$ spotify artist unfollow [<id|uri|url|query>...] [--uris-file <path>] [-]
```

</div>

## Shows, Episodes & Audiobooks <Badge type="tip" text="14 commands" />

Full catalog and library parity for podcasts and audiobooks. All read commands support URI, share URL, bare ID, and search-then-act queries; all `save`/`remove` commands support positional inputs, `--uris-file <path>`, and stdin `-` with 40-URI `/me/library` chunking.

### show <Badge type="info" text="SHOWS" />

Get podcast show details, list episodes, or manage saved shows.

```sh
$ spotify show <id|uri|url|query>
$ spotify show episodes <id|uri|url|query> [--limit <1-50>] [--offset <n>]
$ spotify show saved [--limit <1-50>] [--offset <n>]
$ spotify show save [<id|uri|url|query>...] [--uris-file <path>] [-]
$ spotify show remove [<id|uri|url|query>...] [--uris-file <path>] [-]
```

### episode <Badge type="info" text="EPISODES" />

Get podcast episode details or manage saved episodes.

```sh
$ spotify episode <id|uri|url|query>
$ spotify episode saved [--limit <1-50>] [--offset <n>]
$ spotify episode save [<id|uri|url|query>...] [--uris-file <path>] [-]
$ spotify episode remove [<id|uri|url|query>...] [--uris-file <path>] [-]
```

### audiobook <Badge type="info" text="AUDIOBOOKS" />

Get audiobook details, list chapters, or manage saved audiobooks.

```sh
$ spotify audiobook <id|uri|url|query>
$ spotify audiobook chapters <id|uri|url|query> [--limit <1-50>] [--offset <n>]
$ spotify audiobook saved [--limit <1-50>] [--offset <n>]
$ spotify audiobook save [<id|uri|url|query>...] [--uris-file <path>] [-]
$ spotify audiobook remove [<id|uri|url|query>...] [--uris-file <path>] [-]
```

## Playlists <Badge type="tip" text="8 commands" />

Create, edit, and browse playlists. Add, replace, or remove tracks and episodes by URI, URL, ID, search query, name match, or 1-based slot index.

### playlist <Badge type="info" text="PLAYLISTS" />

Get playlist details and metadata. Accepts a Spotify playlist URI, legacy `spotify:user:<user>:playlist:<id>` URI, share URL, bare ID, or search query.

```sh
$ spotify playlist <id|uri|url|query>
```

### playlist list <Badge type="info" text="PLAYLISTS" />

List your playlists (`--limit` 1–50, `--offset` >= 0).

```sh
$ spotify playlist list [--limit <1-50>] [--offset <n>]
```

### playlist items <Badge type="info" text="PLAYLISTS" />

List items in a playlist (tracks, podcast episodes, local tracks, and unavailable slots with raw 1-based slot positions; `--limit` 1–100, `--offset` >= 0). Accepts a playlist URI, share URL, bare ID, or search query.

```sh
$ spotify playlist items <id|uri|url|query> [--limit <1-100>] [--offset <n>]
```

### playlist add <Badge type="info" text="PLAYLISTS" />

Add tracks or episodes by URI, share URL, ID, or search query, optionally at a set position (automatically chunked at 100 URIs per request, advancing `--position` per chunk). Read more inputs from `--uris-file` or stdin with `-`; inputs from all sources are combined. Requires an explicit playlist URI, share URL, or bare ID.

```sh
$ spotify playlist add <id|uri|url> [<uri|id|query>...] [--uris-file <path>] [-] [--type track|episode] [--position <n>]
```

| Option | Type | Description |
|---|---|---|
| `<id\|uri\|url>` | `string` | Target playlist ID, URI, or share URL |
| `[<uri\|id\|query>...]` | `string` | One or more track or episode URIs, URLs, IDs, or search queries |
| `--uris-file` | `path` | File of URIs/URLs/IDs/queries, one per line. Blank lines and `#` comments are ignored. |
| `-` | sentinel | Read URIs/URLs/IDs/queries from stdin (one per line). |
| `--type` | `string` | Default type for bare IDs and queries: `track` (default) or `episode` |
| `--position` | `integer` | Zero-based insert position (`>= 0`) |

```sh
# From a file
$ spotify playlist add 37i9dQZF1DXcBWIGoYBM5M --uris-file uris.txt

# From stdin
$ printf 'spotify:track:aaa\nspotify:episode:bbb\n' | spotify playlist add 37i9dQZF1DXcBWIGoYBM5M -

# Mix positional + file
$ spotify playlist add 37i9dQZF1DXcBWIGoYBM5M spotify:track:aaa --uris-file more.txt
```

### playlist replace <Badge type="info" text="PLAYLISTS" />

Replace all items in a playlist with the given tracks/episodes in order (automatically chunked as `PUT` for the first 100 URIs followed by sequential `POST` chunks), or pass `--clear` to empty the playlist. Requires an explicit playlist URI, share URL, or bare ID.

```sh
$ spotify playlist replace <id|uri|url> ([<uri|id|query>...] [--uris-file <path>] [-] [--type track|episode] | --clear)
```

| Option | Type | Description |
|---|---|---|
| `<id\|uri\|url>` | `string` | Target playlist ID, URI, or share URL |
| `[<uri\|id\|query>...]` | `string` | Ordered track or episode URIs, URLs, IDs, or queries |
| `--uris-file` | `path` | File of URIs/URLs/IDs/queries, one per line |
| `-` | sentinel | Read URIs/URLs/IDs/queries from stdin |
| `--type` | `string` | Default type for bare IDs and queries: `track` (default) or `episode` |
| `--clear` | `boolean` | Empty the playlist (mutually exclusive with item inputs) |

### playlist remove <Badge type="info" text="PLAYLISTS" />

Remove tracks or episodes by URI/URL/ID/query, `--match` substring (track name, artist, episode name, or show), or raw 1-based `--index` slot position (automatically chunked at 100 URIs per request). Read more inputs from `--uris-file` or stdin with `-`. Requires an explicit playlist URI, share URL, or bare ID.

```sh
$ spotify playlist remove <id|uri|url> [<uri|id|query>...] [--uris-file <path>] [-] [--type track|episode] [--match <text>] [--index <n>]
```

| Option | Type | Description |
|---|---|---|
| `<id\|uri\|url>` | `string` | Target playlist ID, URI, or share URL |
| `[<uri\|id\|query>...]` | `string` | Track or episode URIs, URLs, IDs, or queries to remove |
| `--uris-file` | `path` | File of URIs/URLs/IDs/queries, one per line. Blank lines and `#` comments are ignored. |
| `-` | sentinel | Read URIs/URLs/IDs/queries from stdin (one per line). |
| `--type` | `string` | Default type for bare IDs and queries: `track` (default) or `episode` |
| `--match` | `string` | Remove items matching title, artist, or show name (repeatable; non-empty) |
| `--index` | `string` | Remove items at raw 1-based slot positions (comma-separated, repeatable) |

At least one of `uri`, `--uris-file`, `-`, `--match`, or `--index` is required.

```sh
# Remove by name match
$ spotify playlist remove 37i9dQZF1DXcBWIGoYBM5M --match "Bohemian"

# Remove by raw 1-based slot index
$ spotify playlist remove 37i9dQZF1DXcBWIGoYBM5M --index 1,3,5

# Remove URIs listed in a file
$ spotify playlist remove 37i9dQZF1DXcBWIGoYBM5M --uris-file remove-list.txt
```

### playlist create <Badge type="info" text="PLAYLISTS" />

Create a new playlist.

```sh
$ spotify playlist create <name> [--description <text>] [--public|--private] [--collaborative]
```

| Option | Type | Description |
|---|---|---|
| `<name>` | `string` | Playlist name |
| `--description` | `string` | Playlist description |
| `--public` / `--private` | `boolean` | Make the playlist public or private (mutually exclusive) |
| `--collaborative` | `boolean` | Make the playlist collaborative (automatically sets private; incompatible with `--public`) |

### playlist update <Badge type="info" text="PLAYLISTS" />

Update a playlist by explicit ID, URI, or share URL. Provide at least one field flag.

```sh
$ spotify playlist update <id|uri|url> [--name <text>] [--description <text>] [--public|--private] [--collaborative|--no-collaborative]
```

| Option | Type | Description |
|---|---|---|
| `<id\|uri\|url>` | `string` | Playlist ID, URI, or share URL |
| `--name` | `string` | New playlist name (non-empty) |
| `--description` | `string` | New description (pass `""` to clear) |
| `--public` / `--private` | `boolean` | Make the playlist public or private (mutually exclusive) |
| `--collaborative` / `--no-collaborative` | `boolean` | Toggle collaborative mode (mutually exclusive; `--public` + `--collaborative` is rejected) |

```sh
# Make a playlist private
$ spotify playlist update 37i9dQZF1DXcBWIGoYBM5M --private

# Rename and clear the description in one call
$ spotify playlist update 37i9dQZF1DXcBWIGoYBM5M --name "New Name" --description ""
```

## User <Badge type="tip" text="2 canonical + 5 shortcuts" />

View your profile and top music under the canonical `user` group (`spotify user me`, `spotify user top`) or ergonomic top-level shortcuts (`spotify me`, `spotify top`, `spotify following`, `spotify follow`, `spotify unfollow`).

### user me / me <Badge type="info" text="USER" />

Get the current user's profile.

```sh
$ spotify user me
$ spotify me
```

### user top / top <Badge type="info" text="USER" />

Your top artists or tracks over different time ranges (`--limit` 1–50, `--offset` >= 0).

```sh
$ spotify user top <artists|tracks> [--time-range <range>] [--limit <1-50>] [--offset <n>]
$ spotify top <artists|tracks> [--time-range <range>] [--limit <1-50>] [--offset <n>]
```

| Option | Type | Default | Description |
|---|---|---|---|
| `<artists\|tracks>` | `string` | | Item type |
| `--time-range` | `string` | `medium_term` | `short` / `short_term` (4 weeks), `medium` / `medium_term` (6 months), `long` / `long_term` (all time) |
| `--limit` | `integer` | | Number of items (`1`–`50`) |
| `--offset` | `integer` | | Result offset (`>= 0`) |

```json
{
  "type": "artists",
  "items": [
    { "id": "4Z8W4fKeB5YxbusRsdQVPb", "uri": "spotify:artist:4Z8W4fKeB5YxbusRsdQVPb", "name": "Radiohead", "genres": ["art rock"], "followers": 10000000 }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

### following <Badge type="info" text="USER" />

Shortcut for `spotify artist following`. List followed artists with cursor pagination (`--limit` 1–50).

```sh
$ spotify following [--limit <1-50>] [--after <artist_id>]
```

| Option | Type | Description |
|---|---|---|
| `--limit` | `integer` | Number of items (`1`–`50`) |
| `--after` | `string` | Last artist ID from the previous page |

<div class="compact-grid">

### follow <Badge type="info" text="USER" />

Shortcut for `spotify artist follow`. Follow artists by ID, URI, share URL, search query, `--uris-file <path>`, or stdin `-`.

```sh
$ spotify follow [<id|uri|url|query>...] [--uris-file <path>] [-]
```

### unfollow <Badge type="info" text="USER" />

Shortcut for `spotify artist unfollow`. Unfollow artists by ID, URI, share URL, search query, `--uris-file <path>`, or stdin `-`.

```sh
$ spotify unfollow [<id|uri|url|query>...] [--uris-file <path>] [-]
```

</div>

## Metadata Cache <Badge type="tip" text="2 commands" />

`spotify-cli` caches normalized item summaries locally at `~/.spotify-cli/cache.json` (`version: 2`, `<type>:<id>` keys, 500-entry sliding LRU, fixed 30-day TTL, `0o600` atomic writes) from direct single-item reads, search-then-act, and mutation enrichment so repeated mutations skip redundant Spotify metadata lookups. Pass global `--no-cache` to bypass both reads and writes.

### cache status <Badge type="info" text="CACHE" />

Inspect local metadata cache state (`ready`, `empty`, or `corrupted`), entry and expired counts, capacity, TTL, and path. Always exits `0`.

```sh
$ spotify cache status
```

**OUTPUT**

```json
{
  "status": "ready",
  "entries": 42,
  "expired_entries": 2,
  "max_entries": 500,
  "ttl_days": 30,
  "path": "~/.spotify-cli/cache.json"
}
```

### cache clear <Badge type="info" text="CACHE" />

Delete `~/.spotify-cli/cache.json` idempotently. Exits `0` with `cleared_entries: 0` when already missing or corrupted, and fails with `API_ERROR` (exit code `3`) only if deleting an existing file fails at the OS level.

```sh
$ spotify cache clear
```

**OUTPUT**

```json
{ "status": "cleared", "cleared_entries": 42 }
```

## Exit Codes

All commands use the same exit codes.

| Code | Name | Meaning |
|---|---|---|
| `0` | `SUCCESS` | Command completed successfully |
| `1` | `ARGS` | Invalid arguments or missing required options |
| `2` | `AUTH` | Not logged in or token expired |
| `3` | `API` | Spotify API returned an error (4xx/5xx) |
| `4` | `NETWORK` | Network connectivity failure or 15s request timeout |

### Error Codes

| Exit | Codes |
|---|---|
| `1` | `MISSING_ARGUMENT`, `INVALID_ARGUMENT`, `UNKNOWN_COMMAND` |
| `2` | `NOT_LOGGED_IN`, `TOKEN_EXPIRED`, `TOKEN_CORRUPTED`, `MISSING_CLIENT_ID`, `OAUTH_FAILED` |
| `3` | `API_ERROR`, `RATE_LIMITED`, `NOT_FOUND`, `FORBIDDEN`, `DEPRECATED`, `NO_ACTIVE_DEVICE`, `PREMIUM_REQUIRED` |
| `4` | `NETWORK_ERROR` |

Errors are written to stderr as JSON (or plaintext with `--text`):

```json
{ "error": "No active device found", "details": { "code": "NO_ACTIVE_DEVICE" } }
```

```sh
# With --text
Error: No active device found [NO_ACTIVE_DEVICE]
```
