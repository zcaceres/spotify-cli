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
  /** Global `--no-cache` bypass state set by `src/cli.ts` before dispatch (CA-6, D47). */
  noCache?: boolean;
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
import { authStatusCommand, loginCommand, logoutCommand } from "./auth.js";
import { cacheClearCommand, cacheStatusCommand } from "./cache.ts";
import {
  albumCommand,
  albumTracksCommand,
  artistAlbumsCommand,
  artistCommand,
  audiobookChaptersCommand,
  audiobookCommand,
  audioFeaturesCommand,
  episodeCommand,
  followCommand,
  followingCommand,
  meCommand,
  recommendationsCommand,
  removeAlbumsCommand,
  removeAudiobooksCommand,
  removeEpisodesCommand,
  removeShowsCommand,
  removeTracksCommand,
  saveAlbumsCommand,
  saveAudiobooksCommand,
  savedAlbumsCommand,
  savedAudiobooksCommand,
  savedEpisodesCommand,
  savedShowsCommand,
  savedTracksCommand,
  saveEpisodesCommand,
  saveShowsCommand,
  saveTracksCommand,
  searchCommand,
  showCommand,
  showEpisodesCommand,
  topCommand,
  trackCommand,
  trackFindCommand,
  unfollowCommand,
} from "./catalog.ts";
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

  // Search (CL-1, D40, D44)
  [
    "search",
    {
      handler: searchCommand,
      description: "Search Spotify catalog (track, album, artist, playlist, show, episode, audiobook)",
      usage:
        "spotify search <query> [--type track,album,artist,playlist,show,episode,audiobook] [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatSearch,
    },
  ],

  // Tracks (CL-2, CL-8, CL-9, CL-11, D42, D43, D44)
  [
    "track",
    {
      handler: trackCommand,
      description: "Get track details",
      usage: "spotify track <id|uri|url|query>",
      textFormat: fmt.formatTrack,
    },
  ],
  [
    "track find",
    {
      handler: trackFindCommand,
      description: "Find canonical track by title + artist",
      usage: "spotify track find --title <title> --artist <artist>",
      textFormat: fmt.formatTrack,
    },
  ],
  [
    "track saved",
    {
      handler: savedTracksCommand,
      description: "List saved tracks",
      usage: "spotify track saved [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatSavedTracks,
    },
  ],
  [
    "track save",
    {
      handler: saveTracksCommand,
      description: "Save tracks to library",
      usage: "spotify track save [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatTrackSave,
    },
  ],
  [
    "track remove",
    {
      handler: removeTracksCommand,
      description: "Remove saved tracks",
      usage: "spotify track remove [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatTrackRemove,
    },
  ],
  [
    "track features",
    {
      handler: audioFeaturesCommand,
      description: "Track audio features (deprecated by Spotify)",
      usage: "spotify track features <id|uri|url|query>",
      textFormat: fmt.formatAudioFeatures,
    },
  ],
  [
    "track recommendations",
    {
      handler: recommendationsCommand,
      description: "Get track recommendations (deprecated by Spotify)",
      usage:
        "spotify track recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>]",
      textFormat: fmt.formatRecommendations,
    },
  ],

  // Albums (CL-3, CL-8, CL-9, D42, D43, D44)
  [
    "album",
    {
      handler: albumCommand,
      description: "Get album details",
      usage: "spotify album <id|uri|url|query>",
      textFormat: fmt.formatAlbum,
    },
  ],
  [
    "album tracks",
    {
      handler: albumTracksCommand,
      description: "List album tracks",
      usage: "spotify album tracks <id|uri|url|query> [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatAlbumTracks,
    },
  ],
  [
    "album saved",
    {
      handler: savedAlbumsCommand,
      description: "List saved albums",
      usage: "spotify album saved [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatSavedAlbums,
    },
  ],
  [
    "album save",
    {
      handler: saveAlbumsCommand,
      description: "Save albums to library",
      usage: "spotify album save [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatAlbumSave,
    },
  ],
  [
    "album remove",
    {
      handler: removeAlbumsCommand,
      description: "Remove saved albums",
      usage: "spotify album remove [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatAlbumRemove,
    },
  ],

  // Artists (CL-4, CL-8, CL-9, D41, D42, D43, D44)
  [
    "artist",
    {
      handler: artistCommand,
      description: "Get artist details",
      usage: "spotify artist <id|uri|url|query>",
      textFormat: fmt.formatArtist,
    },
  ],
  [
    "artist albums",
    {
      handler: artistAlbumsCommand,
      description: "List an artist's albums",
      usage:
        "spotify artist albums <id|uri|url|query> [--include-groups album,single,appears_on,compilation] [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatArtistAlbums,
    },
  ],
  [
    "artist following",
    {
      handler: followingCommand,
      description: "List followed artists",
      usage: "spotify artist following [--limit <1-50>] [--after <artist_id>]",
      textFormat: fmt.formatFollowing,
    },
  ],
  [
    "artist follow",
    {
      handler: followCommand,
      description: "Follow artists",
      usage: "spotify artist follow [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatFollow,
    },
  ],
  [
    "artist unfollow",
    {
      handler: unfollowCommand,
      description: "Unfollow artists",
      usage: "spotify artist unfollow [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatUnfollow,
    },
  ],

  // Shows (CL-5, CL-8, CL-9, D40, D42, D43, D44)
  [
    "show",
    {
      handler: showCommand,
      description: "Get podcast show details",
      usage: "spotify show <id|uri|url|query>",
      textFormat: fmt.formatShow,
    },
  ],
  [
    "show episodes",
    {
      handler: showEpisodesCommand,
      description: "List episodes of a podcast show",
      usage: "spotify show episodes <id|uri|url|query> [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatShowEpisodes,
    },
  ],
  [
    "show saved",
    {
      handler: savedShowsCommand,
      description: "List saved podcast shows",
      usage: "spotify show saved [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatSavedShows,
    },
  ],
  [
    "show save",
    {
      handler: saveShowsCommand,
      description: "Save podcast shows to library",
      usage: "spotify show save [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatLibraryMutation,
    },
  ],
  [
    "show remove",
    {
      handler: removeShowsCommand,
      description: "Remove saved podcast shows",
      usage: "spotify show remove [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatLibraryMutation,
    },
  ],

  // Episodes (CL-6, CL-8, CL-9, D40, D42, D43, D44)
  [
    "episode",
    {
      handler: episodeCommand,
      description: "Get podcast episode details",
      usage: "spotify episode <id|uri|url|query>",
      textFormat: fmt.formatEpisode,
    },
  ],
  [
    "episode saved",
    {
      handler: savedEpisodesCommand,
      description: "List saved podcast episodes",
      usage: "spotify episode saved [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatSavedEpisodes,
    },
  ],
  [
    "episode save",
    {
      handler: saveEpisodesCommand,
      description: "Save podcast episodes to library",
      usage: "spotify episode save [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatLibraryMutation,
    },
  ],
  [
    "episode remove",
    {
      handler: removeEpisodesCommand,
      description: "Remove saved podcast episodes",
      usage: "spotify episode remove [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatLibraryMutation,
    },
  ],

  // Audiobooks (CL-7, CL-8, CL-9, D40, D42, D43, D44)
  [
    "audiobook",
    {
      handler: audiobookCommand,
      description: "Get audiobook details",
      usage: "spotify audiobook <id|uri|url|query>",
      textFormat: fmt.formatAudiobook,
    },
  ],
  [
    "audiobook chapters",
    {
      handler: audiobookChaptersCommand,
      description: "List chapters of an audiobook",
      usage: "spotify audiobook chapters <id|uri|url|query> [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatAudiobookChapters,
    },
  ],
  [
    "audiobook saved",
    {
      handler: savedAudiobooksCommand,
      description: "List saved audiobooks",
      usage: "spotify audiobook saved [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatSavedAudiobooks,
    },
  ],
  [
    "audiobook save",
    {
      handler: saveAudiobooksCommand,
      description: "Save audiobooks to library",
      usage: "spotify audiobook save [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatLibraryMutation,
    },
  ],
  [
    "audiobook remove",
    {
      handler: removeAudiobooksCommand,
      description: "Remove saved audiobooks",
      usage: "spotify audiobook remove [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatLibraryMutation,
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

  // User — canonical `user <subcommand>` group and top-level shortcuts (CL-10, D41, D43, D44)
  [
    "user me",
    { handler: meCommand, description: "Current user profile", usage: "spotify user me", textFormat: fmt.formatMe },
  ],
  [
    "user top",
    {
      handler: topCommand,
      description: "Top artists or tracks",
      usage: "spotify user top <artists|tracks> [--time-range short|medium|long] [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatTop,
    },
  ],
  ["me", { handler: meCommand, description: "Current user profile", usage: "spotify me", textFormat: fmt.formatMe }],
  [
    "top",
    {
      handler: topCommand,
      description: "Top artists or tracks",
      usage: "spotify top <artists|tracks> [--time-range short|medium|long] [--limit <1-50>] [--offset <n>]",
      textFormat: fmt.formatTop,
    },
  ],
  [
    "following",
    {
      handler: followingCommand,
      description: "List followed artists",
      usage: "spotify following [--limit <1-50>] [--after <artist_id>]",
      textFormat: fmt.formatFollowing,
    },
  ],
  [
    "follow",
    {
      handler: followCommand,
      description: "Follow artists",
      usage: "spotify follow [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatFollow,
    },
  ],
  [
    "unfollow",
    {
      handler: unfollowCommand,
      description: "Unfollow artists",
      usage: "spotify unfollow [<id|uri|url|query>...] [--uris-file <path>] [-]",
      textFormat: fmt.formatUnfollow,
    },
  ],

  // Metadata Cache (CA-3, CA-4, D6, D8, D47, D48)
  [
    "cache status",
    {
      handler: cacheStatusCommand,
      description: "Show local metadata cache status, entry counts, TTL, and path",
      usage: "spotify cache status",
      textFormat: fmt.formatCacheStatus,
    },
  ],
  [
    "cache clear",
    {
      handler: cacheClearCommand,
      description: "Clear the local metadata cache",
      usage: "spotify cache clear",
      textFormat: fmt.formatCacheClear,
    },
  ],
]);
