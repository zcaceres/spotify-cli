# spotify-cli

[![CI](https://github.com/zcaceres/spotify-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/zcaceres/spotify-cli/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Version](https://img.shields.io/badge/version-1.0.0-blue)

Secure, agent (and human) friendly CLI for playback, search, playlists, and library management. JSON output. PKCE auth.

**[Documentation](https://spotify-cli.zach.dev/)** · **[Commands](https://spotify-cli.zach.dev/#commands)** · **[API](https://spotify-cli.zach.dev/api/)** · **[llms.txt](https://spotify-cli.zach.dev/llms.txt)** · **[Releases](https://github.com/zcaceres/spotify-cli/releases)**

## Quick start

### Install

Install via Homebrew (macOS & Linux):

```bash
brew install zcaceres/tap/spotify-cli
```

Or download the latest binary for your platform from [Releases](https://github.com/zcaceres/spotify-cli/releases):

```bash
chmod +x spotify-darwin-arm64
xattr -d com.apple.quarantine spotify-darwin-arm64  # macOS only
sudo mv spotify-darwin-arm64 /usr/local/bin/spotify
```

Or run from source with [Bun](https://bun.sh):

```bash
git clone https://github.com/zcaceres/spotify-cli.git
cd spotify-cli && bun install
bun run src/cli.ts <command>  # instead of `spotify <command>`
```

### Set up a Spotify app

1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
2. Click **Create App**, set redirect URI to `http://127.0.0.1:8888/callback`
3. Copy the **Client ID**

### Log in

```bash
spotify auth login --client-id <your-client-id>
# Headless / SSH environments:
spotify auth login --no-browser --client-id <your-client-id>
```

### Try it

```bash
spotify now                                          # what's playing
spotify now --text                                   # concise human-readable text
spotify search "bohemian rhapsody" --type track      # search
spotify play --uri spotify:track:6rqhFgbbKwnb9MLmUQDhG6
spotify track saved --limit 5 | jq '.items[].item.name' # pipe JSON anywhere
spotify cache status --text                          # inspect local metadata cache
```

## Features

- **Full audio catalog & playback parity** — tracks, albums, artists, playlists, podcast shows, episodes, and audiobooks across canonical resource groups (`auth`, `player`, `track`, `album`, `artist`, `playlist`, `show`, `episode`, `audiobook`, `user`, `search`, `cache`) plus top-level playback shortcuts
- **Dual output modes** — structured JSON to stdout by default and co-equal `--text` output with full field parity
- **Search-then-act & batch inputs** — pass URIs, `open.spotify.com` share URLs, 22-character IDs, natural-language queries, `--uris-file <path>`, or stdin `-`
- **Enriched output & local LRU cache** — mutations resolve opaque IDs to human/agent-readable metadata cached locally (`~/.spotify-cli/cache.json`, 30-day TTL, `0o600`, `--no-cache` bypass, `cache status` / `cache clear`)
- **PKCE auth** — no client secret, headless `--no-browser` support, atomic `0o600` token persistence, automatic proactive and 401 token refresh
- **Structured errors & HTTP resilience** — JSON or `--text` errors to stderr with [error codes](https://spotify-cli.zach.dev/#cache-resilience), 15s request timeouts, bounded `429` retries, and automatic 40/100-URI batch chunking
- **Zero config** — standalone compiled binaries with no runtime dependencies

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | Invalid arguments |
| 2 | Auth error |
| 3 | Spotify API error |
| 4 | Network error |

## Known limitations

- `track features` and `track recommendations` are restricted for Spotify apps created after November 2024 unless you have extended quota mode approval (both return `ErrorCode.DEPRECATED`).
- As of February 2026, Spotify apps in development mode can no longer use batch `GET` endpoints. The CLI caches item summaries locally and fetches uncached items individually when enriching mutations.

## License

MIT. Not affiliated with or endorsed by Spotify AB.
