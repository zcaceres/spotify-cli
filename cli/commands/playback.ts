import {
  formatCurrentlyPlaying,
  formatDevices,
  formatPlaybackError,
  formatPlaybackState,
  formatPlayHistory,
  formatQueue,
} from "../../src/playback/format.ts";
import type { RecentQueryInput } from "../../src/playback/nouns.ts";
import {
  parseCurrentlyPlaying,
  parseDevices,
  parsePlaybackState,
  parsePlayHistory,
  parseQueue,
  validateRecentQuery,
} from "../../src/playback/verbs.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";

function parseTextMode(args: readonly string[]): Result<OutputMode, string> {
  let mode: OutputMode = "json";
  for (const token of args) {
    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }
  return ok(mode);
}

function parseRecentArgs(
  args: readonly string[],
): Result<{ readonly mode: OutputMode; readonly input: RecentQueryInput }, string> {
  let mode: OutputMode = "json";
  let limit: string | undefined;
  let after: string | undefined;
  let before: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;

    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    if (token === "--limit") {
      limit = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--limit=")) {
      limit = token.slice("--limit=".length);
      continue;
    }
    if (token === "--after") {
      after = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--after=")) {
      after = token.slice("--after=".length);
      continue;
    }
    if (token === "--before") {
      before = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--before=")) {
      before = token.slice("--before=".length);
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }

  return ok({
    mode,
    input: {
      ...(limit !== undefined ? { limit } : {}),
      ...(after !== undefined ? { after } : {}),
      ...(before !== undefined ? { before } : {}),
    },
  });
}

/** Domain command running `get state` (`GET /me/player?additional_types=track,episode`). */
export const playerStateCmd: Command = {
  kind: "domain",
  usage: "player-state [--text[=true|false]]",
  summary: "inspect full active playback state (device, shuffle, repeat, track/episode/ad)",
  run: async (args, world) => {
    const mode = parseTextMode(args);
    if (!mode.ok) return mode;

    const fetched = await world.spotifyApi.getPlaybackState();
    if (!fetched.ok) return err(formatPlaybackError(fetched.error));

    const parsed = parsePlaybackState(fetched.value);
    if (!parsed.ok) return err(formatPlaybackError(parsed.error));

    return ok(formatPlaybackState(parsed.value, mode.value));
  },
};

/** Domain command running `get now` (`GET /me/player/currently-playing?additional_types=track,episode`). */
export const nowCmd: Command = {
  kind: "domain",
  usage: "now [--text[=true|false]]",
  summary: "inspect currently playing track, episode, ad, or idle state",
  run: async (args, world) => {
    const mode = parseTextMode(args);
    if (!mode.ok) return mode;

    const fetched = await world.spotifyApi.getCurrentlyPlaying();
    if (!fetched.ok) return err(formatPlaybackError(fetched.error));

    const parsed = parseCurrentlyPlaying(fetched.value);
    if (!parsed.ok) return err(formatPlaybackError(parsed.error));

    return ok(formatCurrentlyPlaying(parsed.value, mode.value));
  },
};

/** Domain command running `list devices` (`GET /me/player/devices`). */
export const devicesCmd: Command = {
  kind: "domain",
  usage: "devices [--text[=true|false]]",
  summary: "list available Spotify Connect playback devices",
  run: async (args, world) => {
    const mode = parseTextMode(args);
    if (!mode.ok) return mode;

    const fetched = await world.spotifyApi.getDevices();
    if (!fetched.ok) return err(formatPlaybackError(fetched.error));

    const parsed = parseDevices(fetched.value);
    if (!parsed.ok) return err(formatPlaybackError(parsed.error));

    return ok(formatDevices(parsed.value, mode.value));
  },
};

/** Domain command running `list queue` (`GET /me/player/queue`). */
export const queueCmd: Command = {
  kind: "domain",
  usage: "queue [--text[=true|false]]",
  summary: "inspect currently playing item and playback queue",
  run: async (args, world) => {
    const mode = parseTextMode(args);
    if (!mode.ok) return mode;

    const fetched = await world.spotifyApi.getQueue();
    if (!fetched.ok) return err(formatPlaybackError(fetched.error));

    const parsed = parseQueue(fetched.value);
    if (!parsed.ok) return err(formatPlaybackError(parsed.error));

    return ok(formatQueue(parsed.value, mode.value));
  },
};

/** Domain command running `get recent` (`GET /me/player/recently-played`). */
export const recentCmd: Command = {
  kind: "domain",
  usage: "recent [--limit <1-50>] [--after <ms>] [--before <ms>] [--text[=true|false]]",
  summary: "list recently played tracks with cursor validation",
  run: async (args, world) => {
    const parsedArgs = parseRecentArgs(args);
    if (!parsedArgs.ok) return parsedArgs;

    const validated = validateRecentQuery(parsedArgs.value.input);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const fetched = await world.spotifyApi.getRecentlyPlayed(validated.value);
    if (!fetched.ok) return err(formatPlaybackError(fetched.error));

    const parsed = parsePlayHistory(fetched.value);
    if (!parsed.ok) return err(formatPlaybackError(parsed.error));

    return ok(formatPlayHistory(parsed.value, parsedArgs.value.mode));
  },
};
