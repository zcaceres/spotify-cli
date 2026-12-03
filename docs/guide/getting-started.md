# Getting Started

## Installation

### Pre-built binary (recommended)

Download the latest binary from [Releases](/releases), make it executable, and move it to your PATH:

```bash
chmod +x spotify-darwin-arm64
sudo mv spotify-darwin-arm64 /usr/local/bin/spotify
```

On macOS, remove the quarantine flag because the binary is unsigned:

```bash
xattr -d com.apple.quarantine /usr/local/bin/spotify
```

Check the installation:

```bash
spotify --help
```

### From source

Requires [Bun](https://bun.sh).

```bash
git clone https://github.com/zcaceres/spotify-cli.git
cd spotify-cli
bun install
```

When running from source, replace `spotify` below with `bun run src/cli.ts`.

## Create a Spotify App

1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
2. Click **Create App**
3. Set the **Redirect URI** to `http://127.0.0.1:8888/callback`
4. Copy the **Client ID**

Playback controls require Spotify Premium. Search and library commands work with any account.

## Authentication

The CLI uses OAuth 2.0 PKCE, so it needs no client secret. Log in before running commands (you can also set `SPOTIFY_CLIENT_ID` instead of passing `--client-id`):

```bash
spotify auth login --client-id <your-client-id>
```

Your browser opens for approval. For headless or SSH environments, pass `--no-browser` and paste the full redirected callback URL when prompted. Tokens are saved atomically (`0o600`) to `~/.spotify-cli/tokens.json` and refreshed automatically.

## First commands

See what's playing:

```bash
spotify now
```

Find and play a track:

```bash
spotify search "bohemian rhapsody" --type track
spotify play --uri spotify:track:6rqhFgbbKwnb9MLmUQDhG6
```

Save or queue tracks by name:

```bash
spotify track save "bohemian rhapsody"
spotify queue add "never gonna give you up"
```

Browse your library:

```bash
spotify track saved --limit 5
spotify playlist list
```

Control playback:

```bash
spotify pause
spotify next
spotify volume 80
```

## Output formats

Commands write JSON to stdout by default, so you can pipe it into other tools:

```bash
spotify now | jq '.item.name'
spotify track saved --limit 50 | jq '[.items[].item.name]'
```

Use `--text` for plain text:

```bash
spotify now --text
# Playing: Thunderstruck - AC/DC (The Razors Edge)
# Progress: 42000 / 292000 ms

spotify volume 80 --text
# Volume set to 80
```

Pass `--no-cache` on any command to bypass reading and writing the local metadata cache (`~/.spotify-cli/cache.json`), or inspect and clear it with `spotify cache status` and `spotify cache clear`.

Errors go to stderr as JSON, or plain text with `--text`. Each includes an [error code](/commands#exit-codes).

## Troubleshooting

**"No active device":** Open Spotify on your phone, desktop, or the web before running playback commands. Use `spotify devices` to list devices.

**"Token expired":** If token refresh fails, run `spotify auth login --client-id <id>` again.

**"Command not found: spotify":** Put the binary in your PATH or run it with its full path.
