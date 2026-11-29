/**
 * Command registry for the Spotify CLI.
 *
 * Maps command names (e.g. `"play"`, `"search"`) to their handler
 * functions and descriptions. This is the single source of truth
 * for all available CLI commands.
 *
 * @module
 */

/** Parsed CLI arguments passed to each command handler. */
export interface ParsedArgs {
  /** Non-flag arguments in the order they were provided. */
  positional: string[];
  /** Flag values keyed by name (without `--` prefix). Boolean flags have an empty string value. */
  flags: Record<string, string>;
  /** Flags that appeared more than once. All values collected in order. */
  multiFlags: Record<string, string[]>;
}

/** A function that handles a CLI command. */
export type CommandHandler = (args: ParsedArgs) => Promise<void>;

/** @internal */
export interface CommandDef {
  handler: CommandHandler;
  description: string;
  usage?: string;
  /** Text formatter for `--text` output mode. */
  textFormat: (data: unknown) => string;
}

import * as fmt from "../formatters.js";
import {
  albumCommand,
  albumTracksCommand,
  removeAlbumsCommand,
  saveAlbumsCommand,
  savedAlbumsCommand,
} from "./albums.js";
import { authStatusCommand, loginCommand, logoutCommand } from "./auth.js";
import {
  devicesCommand,
  nextCommand,
  nowCommand,
  pauseCommand,
  playCommand,
  playerStateCommand,
  prevCommand,
  queueAddCommand,
  queueCommand,
  recentCommand,
  repeatCommand,
  seekCommand,
  shuffleCommand,
  transferCommand,
  volumeCommand,
} from "./player.js";
import {
  playlistAddCommand,
  playlistCommand,
  playlistCreateCommand,
  playlistItemsCommand,
  playlistRemoveCommand,
  playlistReplaceCommand,
  playlistsCommand,
  playlistUpdateCommand,
} from "./playlists.js";
import { searchCommand } from "./search.js";
import {
  audioFeaturesCommand,
  recommendationsCommand,
  removeTracksCommand,
  savedTracksCommand,
  saveTracksCommand,
  trackCommand,
  trackFindCommand,
} from "./tracks.js";
import { followCommand, followingCommand, meCommand, topCommand, unfollowCommand } from "./user.js";

/** Registry of all CLI commands, keyed by command name (space-separated for subcommands). */
export const commands = new Map<string, CommandDef>([
  // Auth (D4, D6)
  [
    "auth login",
    {
      handler: loginCommand,
      description: "OAuth PKCE login (local callback or --no-browser)",
      usage: "spotify auth login [--client-id <id>] [--no-browser]",
      textFormat: fmt.formatLogin,
    },
  ],
  [
    "auth logout",
    {
      handler: logoutCommand,
      description: "Clear stored tokens (preserves client config)",
      usage: "spotify auth logout",
      textFormat: fmt.formatLogout,
    },
  ],
  [
    "auth status",
    {
      handler: authStatusCommand,
      description: "Show token validity, expiry & scopes",
      usage: "spotify auth status",
      textFormat: fmt.formatAuthStatus,
    },
  ],

  // Player — canonical `player <subcommand>` group and top-level playback shortcuts (D3, D6, D24)
  [
    "player state",
    {
      handler: playerStateCommand,
      description: "Full active playback state (device, shuffle, repeat, item)",
      usage: "spotify player state",
      textFormat: fmt.formatPlaybackState,
    },
  ],
  [
    "player now",
    {
      handler: nowCommand,
      description: "Currently playing track, episode, or ad",
      usage: "spotify player now",
      textFormat: fmt.formatNow,
    },
  ],
  [
    "player play",
    {
      handler: playCommand,
      description: "Start or resume playback",
      usage:
        "spotify player play [<target>] [--uri <uri>] [--context <uri>] [--type <type>] [--device <id>] [--offset <n>] [--position <ms>]",
      textFormat: fmt.formatPlay,
    },
  ],
  [
    "player pause",
    {
      handler: pauseCommand,
      description: "Pause playback",
      usage: "spotify player pause [--device <id>]",
      textFormat: fmt.formatPause,
    },
  ],
  [
    "player next",
    {
      handler: nextCommand,
      description: "Skip to next item",
      usage: "spotify player next [--device <id>]",
      textFormat: fmt.formatNext,
    },
  ],
  [
    "player prev",
    {
      handler: prevCommand,
      description: "Skip to previous item",
      usage: "spotify player prev [--device <id>]",
      textFormat: fmt.formatPrev,
    },
  ],
  [
    "player seek",
    {
      handler: seekCommand,
      description: "Seek to position (ms)",
      usage: "spotify player seek <ms> [--device <id>]",
      textFormat: fmt.formatSeek,
    },
  ],
  [
    "player volume",
    {
      handler: volumeCommand,
      description: "Set volume (0-100)",
      usage: "spotify player volume <0-100> [--device <id>]",
      textFormat: fmt.formatVolume,
    },
  ],
  [
    "player shuffle",
    {
      handler: shuffleCommand,
      description: "Toggle shuffle (on|off)",
      usage: "spotify player shuffle <on|off> [--device <id>]",
      textFormat: fmt.formatShuffle,
    },
  ],
  [
    "player repeat",
    {
      handler: repeatCommand,
      description: "Set repeat mode (off|track|context)",
      usage: "spotify player repeat <off|track|context> [--device <id>]",
      textFormat: fmt.formatRepeat,
    },
  ],
  [
    "player queue",
    {
      handler: queueCommand,
      description: "Show playback queue",
      usage: "spotify player queue",
      textFormat: fmt.formatQueue,
    },
  ],
  [
    "player queue add",
    {
      handler: queueAddCommand,
      description: "Add track or episode to queue",
      usage: "spotify player queue add <target> [--type track|episode] [--device <id>]",
      textFormat: fmt.formatQueueAdd,
    },
  ],
  [
    "player devices",
    {
      handler: devicesCommand,
      description: "List available devices",
      usage: "spotify player devices",
      textFormat: fmt.formatDevices,
    },
  ],
  [
    "player transfer",
    {
      handler: transferCommand,
      description: "Transfer playback to device",
      usage: "spotify player transfer <device_id> [--play[=true|false]]",
      textFormat: fmt.formatTransfer,
    },
  ],
  [
    "player recent",
    {
      handler: recentCommand,
      description: "Recently played tracks",
      usage: "spotify player recent [--limit N] [--after <ms>] [--before <ms>]",
      textFormat: fmt.formatRecent,
    },
  ],
  [
    "now",
    {
      handler: nowCommand,
      description: "Currently playing track, episode, or ad",
      usage: "spotify now",
      textFormat: fmt.formatNow,
    },
  ],
  [
    "play",
    {
      handler: playCommand,
      description: "Start or resume playback",
      usage:
        "spotify play [<target>] [--uri <uri>] [--context <uri>] [--type <type>] [--device <id>] [--offset <n>] [--position <ms>]",
      textFormat: fmt.formatPlay,
    },
  ],
  [
    "pause",
    {
      handler: pauseCommand,
      description: "Pause playback",
      usage: "spotify pause [--device <id>]",
      textFormat: fmt.formatPause,
    },
  ],
  [
    "next",
    {
      handler: nextCommand,
      description: "Skip to next item",
      usage: "spotify next [--device <id>]",
      textFormat: fmt.formatNext,
    },
  ],
  [
    "prev",
    {
      handler: prevCommand,
      description: "Skip to previous item",
      usage: "spotify prev [--device <id>]",
      textFormat: fmt.formatPrev,
    },
  ],
  [
    "seek",
    {
      handler: seekCommand,
      description: "Seek to position (ms)",
      usage: "spotify seek <ms> [--device <id>]",
      textFormat: fmt.formatSeek,
    },
  ],
  [
    "volume",
    {
      handler: volumeCommand,
      description: "Set volume (0-100)",
      usage: "spotify volume <0-100> [--device <id>]",
      textFormat: fmt.formatVolume,
    },
  ],
  [
    "shuffle",
    {
      handler: shuffleCommand,
      description: "Toggle shuffle (on|off)",
      usage: "spotify shuffle <on|off> [--device <id>]",
      textFormat: fmt.formatShuffle,
    },
  ],
  [
    "repeat",
    {
      handler: repeatCommand,
      description: "Set repeat mode (off|track|context)",
      usage: "spotify repeat <off|track|context> [--device <id>]",
      textFormat: fmt.formatRepeat,
    },
  ],
  [
    "queue",
    { handler: queueCommand, description: "Show playback queue", usage: "spotify queue", textFormat: fmt.formatQueue },
  ],
  [
    "queue add",
    {
      handler: queueAddCommand,
      description: "Add track or episode to queue",
      usage: "spotify queue add <target> [--type track|episode] [--device <id>]",
      textFormat: fmt.formatQueueAdd,
    },
  ],
  [
    "devices",
    {
      handler: devicesCommand,
      description: "List available devices",
      usage: "spotify devices",
      textFormat: fmt.formatDevices,
    },
  ],
  [
    "transfer",
    {
      handler: transferCommand,
      description: "Transfer playback to device",
      usage: "spotify transfer <device_id> [--play[=true|false]]",
      textFormat: fmt.formatTransfer,
    },
  ],
  [
    "recent",
    {
      handler: recentCommand,
      description: "Recently played tracks",
      usage: "spotify recent [--limit N] [--after <ms>] [--before <ms>]",
      textFormat: fmt.formatRecent,
    },
  ],

  // Search
  [
    "search",
    {
      handler: searchCommand,
      description: "Search Spotify",
      usage: "spotify search <query> [--type <type>] [--limit N]",
      textFormat: fmt.formatSearch,
    },
  ],

  // Tracks
  [
    "track",
    {
      handler: trackCommand,
      description: "Get track details",
      usage: "spotify track <id>",
      textFormat: fmt.formatTrack,
    },
  ],
  [
    "track find",
    {
      handler: trackFindCommand,
      description: "Find canonical track URI by title + artist",
      usage: "spotify track find --title <title> --artist <artist>",
      textFormat: fmt.formatTrack,
    },
  ],
  [
    "track saved",
    {
      handler: savedTracksCommand,
      description: "List saved tracks",
      usage: "spotify track saved [--limit N] [--offset N]",
      textFormat: fmt.formatSavedTracks,
    },
  ],
  [
    "track save",
    {
      handler: saveTracksCommand,
      description: "Save tracks to library",
      usage: "spotify track save <id...>",
      textFormat: fmt.formatTrackSave,
    },
  ],
  [
    "track remove",
    {
      handler: removeTracksCommand,
      description: "Remove saved tracks",
      usage: "spotify track remove <id...>",
      textFormat: fmt.formatTrackRemove,
    },
  ],
  [
    "track features",
    {
      handler: audioFeaturesCommand,
      description: "Track audio features",
      usage: "spotify track features <id>",
      textFormat: fmt.formatAudioFeatures,
    },
  ],
  [
    "track recommendations",
    {
      handler: recommendationsCommand,
      description: "Get recommendations",
      usage:
        "spotify track recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit N]",
      textFormat: fmt.formatRecommendations,
    },
  ],

  // Albums
  [
    "album",
    {
      handler: albumCommand,
      description: "Get album details",
      usage: "spotify album <id>",
      textFormat: fmt.formatAlbum,
    },
  ],
  [
    "album tracks",
    {
      handler: albumTracksCommand,
      description: "List album tracks",
      usage: "spotify album tracks <id> [--limit N] [--offset N]",
      textFormat: fmt.formatAlbumTracks,
    },
  ],
  [
    "album saved",
    {
      handler: savedAlbumsCommand,
      description: "List saved albums",
      usage: "spotify album saved [--limit N] [--offset N]",
      textFormat: fmt.formatSavedAlbums,
    },
  ],
  [
    "album save",
    {
      handler: saveAlbumsCommand,
      description: "Save albums to library",
      usage: "spotify album save <id...>",
      textFormat: fmt.formatAlbumSave,
    },
  ],
  [
    "album remove",
    {
      handler: removeAlbumsCommand,
      description: "Remove saved albums",
      usage: "spotify album remove <id...>",
      textFormat: fmt.formatAlbumRemove,
    },
  ],

  // Playlists
  [
    "playlist",
    {
      handler: playlistCommand,
      description: "Get playlist details",
      usage: "spotify playlist <id|uri|url|query>",
      textFormat: fmt.formatPlaylist,
    },
  ],
  [
    "playlist list",
    {
      handler: playlistsCommand,
      description: "List your playlists",
      usage: "spotify playlist list [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatPlaylists,
    },
  ],
  [
    "playlist items",
    {
      handler: playlistItemsCommand,
      description: "List playlist items (tracks, episodes, local, unavailable)",
      usage: "spotify playlist items <id|uri|url|query> [--limit <1-100>] [--offset <n>]",
      textFormat: fmt.formatPlaylistItems,
    },
  ],
  [
    "playlist add",
    {
      handler: playlistAddCommand,
      description: "Add tracks or episodes to a playlist",
      usage:
        "spotify playlist add <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--position <n>]",
      textFormat: fmt.formatPlaylistAdd,
    },
  ],
  [
    "playlist replace",
    {
      handler: playlistReplaceCommand,
      description: "Replace all items in a playlist (or clear with --clear)",
      usage:
        "spotify playlist replace <id|uri|url> ([<uri>...] [--uris-file <path>] [-] [--type track|episode] | --clear)",
      textFormat: fmt.formatPlaylistReplace,
    },
  ],
  [
    "playlist remove",
    {
      handler: playlistRemoveCommand,
      description: "Remove tracks or episodes from a playlist",
      usage:
        "spotify playlist remove <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--match <text>] [--index <n>]",
      textFormat: fmt.formatPlaylistRemove,
    },
  ],
  [
    "playlist create",
    {
      handler: playlistCreateCommand,
      description: "Create a new playlist",
      usage: "spotify playlist create <name> [--description <text>] [--public|--private] [--collaborative]",
      textFormat: fmt.formatPlaylistCreate,
    },
  ],
  [
    "playlist update",
    {
      handler: playlistUpdateCommand,
      description: "Update playlist details (name, description, public, collaborative)",
      usage:
        "spotify playlist update <id|uri|url> [--name <text>] [--description <text>] [--public|--private] [--collaborative|--no-collaborative]",
      textFormat: fmt.formatPlaylistUpdate,
    },
  ],

  // User
  ["me", { handler: meCommand, description: "Current user profile", usage: "spotify me", textFormat: fmt.formatMe }],
  [
    "top",
    {
      handler: topCommand,
      description: "Top artists or tracks",
      usage: "spotify top <artists|tracks> [--limit N] [--time-range <short|medium|long>]",
      textFormat: fmt.formatTop,
    },
  ],
  [
    "following",
    {
      handler: followingCommand,
      description: "Followed artists",
      usage: "spotify following [--limit N]",
      textFormat: fmt.formatFollowing,
    },
  ],
  [
    "follow",
    {
      handler: followCommand,
      description: "Follow artists",
      usage: "spotify follow <id...>",
      textFormat: fmt.formatFollow,
    },
  ],
  [
    "unfollow",
    {
      handler: unfollowCommand,
      description: "Unfollow artists",
      usage: "spotify unfollow <id...>",
      textFormat: fmt.formatUnfollow,
    },
  ],
]);
