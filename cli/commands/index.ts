import type { Command } from "../command.ts";
import { apiRequest, authLogin, authLogout, authStatusCmd } from "./auth.ts";
import { browser } from "./browser.ts";
import {
  albumCmd,
  albumTracksCmd,
  artistAlbumsCmd,
  artistCmd,
  audiobookChaptersCmd,
  audiobookCmd,
  episodeCmd,
  searchCmd,
  showCmd,
  showEpisodesCmd,
  trackCmd,
  trackFindCmd,
} from "./catalog.ts";
import { clock } from "./clock.ts";
import { oauth } from "./oauth.ts";
import {
  devicesCmd,
  nextCmd,
  nowCmd,
  pauseCmd,
  playCmd,
  playerStateCmd,
  prevCmd,
  queueAddCmd,
  queueCmd,
  recentCmd,
  repeatCmd,
  seekCmd,
  shuffleCmd,
  transferCmd,
  volumeCmd,
} from "./playback.ts";
import {
  playlistAddCmd,
  playlistCmd,
  playlistCreateCmd,
  playlistItemsCmd,
  playlistListCmd,
  playlistRemoveCmd,
  playlistReplaceCmd,
  playlistUpdateCmd,
} from "./playlists.ts";
import { spotify } from "./spotify.ts";
import { store } from "./store.ts";
import { terminal } from "./terminal.ts";

/**
 * Every harness command, by the name you type. Each context's domain commands live in `./<context>.ts`, and each
 * external system's world commands in `./<system>.ts`. `help` and `reset` belong to the session.
 */
export const commands: Readonly<Record<string, Command>> = {
  album: albumCmd,
  "album-tracks": albumTracksCmd,
  "api-request": apiRequest,
  artist: artistCmd,
  "artist-albums": artistAlbumsCmd,
  audiobook: audiobookCmd,
  "audiobook-chapters": audiobookChaptersCmd,
  "auth-login": authLogin,
  "auth-status": authStatusCmd,
  "auth-logout": authLogout,
  browser,
  clock,
  devices: devicesCmd,
  episode: episodeCmd,
  next: nextCmd,
  now: nowCmd,
  oauth,
  pause: pauseCmd,
  play: playCmd,
  "player-state": playerStateCmd,
  playlist: playlistCmd,
  "playlist-add": playlistAddCmd,
  "playlist-create": playlistCreateCmd,
  "playlist-items": playlistItemsCmd,
  "playlist-list": playlistListCmd,
  "playlist-remove": playlistRemoveCmd,
  "playlist-replace": playlistReplaceCmd,
  "playlist-update": playlistUpdateCmd,
  prev: prevCmd,
  queue: queueCmd,
  "queue-add": queueAddCmd,
  recent: recentCmd,
  repeat: repeatCmd,
  search: searchCmd,
  seek: seekCmd,
  show: showCmd,
  "show-episodes": showEpisodesCmd,
  shuffle: shuffleCmd,
  spotify,
  store,
  terminal,
  track: trackCmd,
  "track-find": trackFindCmd,
  transfer: transferCmd,
  volume: volumeCmd,
};
