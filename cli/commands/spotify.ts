import type {
  CatalogFixtureMode,
  DevicesFixtureMode,
  PlaybackFixtureMode,
  PlaylistFixtureMode,
  PlaylistsListFixtureMode,
  QueueFixtureMode,
  RecentFixtureMode,
} from "../../src/integrations/spotify-api/mock.ts";
import { err, ok } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

const PLAYBACK_MODES: readonly PlaybackFixtureMode[] = ["track", "paused", "episode", "ad", "idle", "malformed"];
const DEVICES_MODES: readonly DevicesFixtureMode[] = ["default", "empty"];
const QUEUE_MODES: readonly QueueFixtureMode[] = ["default", "episode", "empty"];
const RECENT_MODES: readonly RecentFixtureMode[] = ["default", "empty"];
const PLAYLIST_MODES: readonly PlaylistFixtureMode[] = ["default", "mixed", "empty", "malformed"];
const PLAYLISTS_LIST_MODES: readonly PlaylistsListFixtureMode[] = ["default", "empty", "malformed"];
const CATALOG_MODES: readonly CatalogFixtureMode[] = ["default", "empty", "malformed"];

function isOneOf<T extends string>(value: string | undefined, allowed: readonly T[]): value is T {
  return value !== undefined && allowed.some((item) => item === value);
}

/** World command for scripting Spotify Web API responses and playback fixtures. */
export const spotify: Command = {
  kind: "world",
  usage:
    "spotify next-status <status> [retry-after] | spotify next-reason <status> <reason> [message...] | spotify next-timeout | spotify next-network-error | spotify search-empty | spotify lookup-fail | spotify calls | spotify playback <track|paused|episode|ad|idle|malformed> | spotify devices <default|empty> | spotify queue <default|episode|empty> | spotify recent <default|empty> | spotify playlist <default|mixed|empty|malformed> | spotify playlists <default|empty|malformed> | spotify catalog <default|empty|malformed> | spotify last-query | spotify queries | spotify clear-queries",
  summary: "script Spotify Web API responses, playback fixtures, and inspect queries/call count",
  run: async ([sub, arg1, arg2, ...rest], world) => {
    switch (sub) {
      case "next-status": {
        const status = Number(arg1);
        if (!Number.isInteger(status) || status < 100 || status > 599) {
          return err(`not an HTTP status: "${arg1 ?? ""}"`);
        }
        if (arg2 !== undefined) {
          world.spotifyApi.queueStatus(status, arg2);
          return ok([`queued spotify status=${status} retry_after=${arg2}`]);
        }
        world.spotifyApi.queueStatus(status);
        return ok([`queued spotify status=${status}`]);
      }
      case "next-reason": {
        const status = Number(arg1);
        if (!Number.isInteger(status) || status < 100 || status > 599) {
          return err(`not an HTTP status: "${arg1 ?? ""}"`);
        }
        const reason = arg2;
        if (!reason) {
          return err("missing reason (use NONE to omit reason)");
        }
        const message = rest.length > 0 ? rest.join(" ") : undefined;
        world.spotifyApi.queuePlaybackReason(status, reason === "NONE" ? undefined : reason, message);
        return ok([`queued spotify error status=${status} reason=${reason}`]);
      }
      case "next-timeout":
        world.spotifyApi.queueTimeout();
        return ok(["queued spotify timeout"]);
      case "next-network-error":
        world.spotifyApi.queueNetworkError();
        return ok(["queued spotify network_error"]);
      case "search-empty":
        world.spotifyApi.queueSearchEmpty();
        return ok(["next search will return 0 matches"]);
      case "lookup-fail":
        world.spotifyApi.queueLookupFail();
        return ok(["next metadata lookup will fail"]);
      case "calls":
        return ok([`api_calls=${world.spotifyApi.callCount()}`]);
      case "playback": {
        if (!isOneOf(arg1, PLAYBACK_MODES)) {
          return err(`invalid playback fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setPlaybackMode(arg1);
        return ok([`spotify playback=${arg1}`]);
      }
      case "devices": {
        if (!isOneOf(arg1, DEVICES_MODES)) {
          return err(`invalid devices fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setDevicesMode(arg1);
        return ok([`spotify devices=${arg1}`]);
      }
      case "queue": {
        if (!isOneOf(arg1, QUEUE_MODES)) {
          return err(`invalid queue fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setQueueMode(arg1);
        return ok([`spotify queue=${arg1}`]);
      }
      case "recent": {
        if (!isOneOf(arg1, RECENT_MODES)) {
          return err(`invalid recent fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setRecentMode(arg1);
        return ok([`spotify recent=${arg1}`]);
      }
      case "playlist": {
        if (!isOneOf(arg1, PLAYLIST_MODES)) {
          return err(`invalid playlist fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setPlaylistMode(arg1);
        return ok([`spotify playlist=${arg1}`]);
      }
      case "playlists": {
        if (!isOneOf(arg1, PLAYLISTS_LIST_MODES)) {
          return err(`invalid playlists fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setPlaylistsListMode(arg1);
        return ok([`spotify playlists=${arg1}`]);
      }
      case "catalog": {
        if (!isOneOf(arg1, CATALOG_MODES)) {
          return err(`invalid catalog fixture: "${arg1 ?? ""}"`);
        }
        world.spotifyApi.setCatalogMode(arg1);
        return ok([`spotify catalog=${arg1}`]);
      }
      case "last-query":
        return ok([world.spotifyApi.lastQuery()]);
      case "queries": {
        const list = world.spotifyApi.queries();
        return ok(list.length > 0 ? list : ["(none)"]);
      }
      case "clear-queries":
        world.spotifyApi.clearQueries();
        return ok(["cleared spotify queries"]);
      default:
        return err(`usage: ${spotify.usage}`);
    }
  },
};
