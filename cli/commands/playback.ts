import {
  formatCurrentlyPlaying,
  formatDevices,
  formatPlaybackError,
  formatPlaybackState,
  formatPlayHistory,
  formatPlayResult,
  formatQueue,
  formatQueueAddResult,
  formatTransportResult,
} from "../../src/playback/format.ts";
import type { PlayInput, PlayTargetType, QueueAddInput, RecentQueryInput } from "../../src/playback/nouns.ts";
import {
  buildPlayRequest,
  parseCurrentlyPlaying,
  parseDevices,
  parsePlaybackState,
  parsePlayHistory,
  parseQueue,
  validatePlayInput,
  validateQueueAddInput,
  validateRecentQuery,
  validateRepeat,
  validateSeek,
  validateShuffle,
  validateTransfer,
  validateVolume,
} from "../../src/playback/verbs.ts";
import type { ItemSummary, ResolvedMatch } from "../../src/shared/entity.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
import { createHarnessCacheSession } from "../cache-session.ts";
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

function parseTransportArgs(
  args: readonly string[],
  allowPositional: boolean,
): Result<{ readonly mode: OutputMode; readonly deviceId?: string; readonly positional?: string }, string> {
  let mode: OutputMode = "json";
  let deviceId: string | undefined;
  let positional: string | undefined;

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
    if (token === "--device") {
      const value = args[i + 1];
      if (value === undefined || value === "") {
        return err("[1/INVALID_ARGUMENT] --device requires a value");
      }
      deviceId = value;
      i += 1;
      continue;
    }
    if (token.startsWith("--device=")) {
      const value = token.slice("--device=".length);
      if (value === "") return err("[1/INVALID_ARGUMENT] --device requires a value");
      deviceId = value;
      continue;
    }
    if (!token.startsWith("--") && allowPositional && positional === undefined) {
      positional = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }

  return ok({
    mode,
    ...(deviceId !== undefined ? { deviceId } : {}),
    ...(positional !== undefined ? { positional } : {}),
  });
}

function parseTransferArgs(
  args: readonly string[],
): Result<{ readonly mode: OutputMode; readonly deviceId?: string; readonly playFlag?: string }, string> {
  let mode: OutputMode = "json";
  let deviceId: string | undefined;
  let playFlag: string | undefined;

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
    if (token === "--play") {
      playFlag = "true";
      continue;
    }
    if (token.startsWith("--play=")) {
      const value = token.slice("--play=".length);
      if (value === "") {
        return err("[1/INVALID_ARGUMENT] Invalid value for --play: ");
      }
      playFlag = value;
      continue;
    }
    if (!token.startsWith("--") && deviceId === undefined) {
      deviceId = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }

  return ok({
    mode,
    ...(deviceId !== undefined ? { deviceId } : {}),
    ...(playFlag !== undefined ? { playFlag } : {}),
  });
}

/** Domain command running `pause` (`PUT /me/player/pause`). */
export const pauseCmd: Command = {
  kind: "domain",
  usage: "pause [--device <id>] [--text[=true|false]]",
  summary: "pause playback on the active or specified device",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, false);
    if (!parsed.ok) return parsed;

    const result = await world.spotifyApi.pausePlayback(parsed.value.deviceId);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "paused",
          ...(parsed.value.deviceId !== undefined ? { device_id: parsed.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `skip next` (`POST /me/player/next`). */
export const nextCmd: Command = {
  kind: "domain",
  usage: "next [--device <id>] [--text[=true|false]]",
  summary: "skip to the next item in playback",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, false);
    if (!parsed.ok) return parsed;

    const result = await world.spotifyApi.skipToNext(parsed.value.deviceId);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "skipped_next",
          ...(parsed.value.deviceId !== undefined ? { device_id: parsed.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `skip prev` (`POST /me/player/previous`). */
export const prevCmd: Command = {
  kind: "domain",
  usage: "prev [--device <id>] [--text[=true|false]]",
  summary: "skip to the previous item in playback",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, false);
    if (!parsed.ok) return parsed;

    const result = await world.spotifyApi.skipToPrevious(parsed.value.deviceId);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "skipped_previous",
          ...(parsed.value.deviceId !== undefined ? { device_id: parsed.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `seek` (`PUT /me/player/seek`). */
export const seekCmd: Command = {
  kind: "domain",
  usage: "seek <ms> [--device <id>] [--text[=true|false]]",
  summary: "seek to a position in milliseconds",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, true);
    if (!parsed.ok) return parsed;

    const validated = validateSeek(parsed.value.positional, parsed.value.deviceId);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const result = await world.spotifyApi.seekToPosition(validated.value);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "seeked",
          position_ms: validated.value.positionMs,
          ...(validated.value.deviceId !== undefined ? { device_id: validated.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `set volume` (`PUT /me/player/volume`). */
export const volumeCmd: Command = {
  kind: "domain",
  usage: "volume <0-100> [--device <id>] [--text[=true|false]]",
  summary: "set playback volume percentage (0-100)",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, true);
    if (!parsed.ok) return parsed;

    const validated = validateVolume(parsed.value.positional, parsed.value.deviceId);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const result = await world.spotifyApi.setVolume(validated.value);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "volume_set",
          volume: validated.value.volumePercent,
          ...(validated.value.deviceId !== undefined ? { device_id: validated.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `set shuffle` (`PUT /me/player/shuffle`). */
export const shuffleCmd: Command = {
  kind: "domain",
  usage: "shuffle <on|off> [--device <id>] [--text[=true|false]]",
  summary: "enable or disable shuffle playback",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, true);
    if (!parsed.ok) return parsed;

    const validated = validateShuffle(parsed.value.positional, parsed.value.deviceId);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const result = await world.spotifyApi.setShuffle(validated.value);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "shuffle_set",
          shuffle: validated.value.state,
          ...(validated.value.deviceId !== undefined ? { device_id: validated.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `set repeat` (`PUT /me/player/repeat`). */
export const repeatCmd: Command = {
  kind: "domain",
  usage: "repeat <off|track|context> [--device <id>] [--text[=true|false]]",
  summary: "set repeat mode (off, track, or context)",
  run: async (args, world) => {
    const parsed = parseTransportArgs(args, true);
    if (!parsed.ok) return parsed;

    const validated = validateRepeat(parsed.value.positional, parsed.value.deviceId);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const result = await world.spotifyApi.setRepeat(validated.value);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "repeat_set",
          repeat: validated.value.state,
          ...(validated.value.deviceId !== undefined ? { device_id: validated.value.deviceId } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

/** Domain command running `transfer` (`PUT /me/player`). */
export const transferCmd: Command = {
  kind: "domain",
  usage: "transfer <device_id> [--play[=true|false]] [--text[=true|false]]",
  summary: "transfer playback to another Spotify Connect device",
  run: async (args, world) => {
    const parsed = parseTransferArgs(args);
    if (!parsed.ok) return parsed;

    const validated = validateTransfer(parsed.value.deviceId, parsed.value.playFlag);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const result = await world.spotifyApi.transferPlayback(validated.value);
    if (!result.ok) return err(formatPlaybackError(result.error));

    return ok(
      formatTransportResult(
        {
          status: "transferred",
          device_id: validated.value.deviceId,
          ...(validated.value.play !== undefined ? { play: validated.value.play } : {}),
        },
        parsed.value.mode,
      ),
    );
  },
};

function parsePlayArgs(
  args: readonly string[],
): Result<{ readonly mode: OutputMode; readonly input: PlayInput }, string> {
  let mode: OutputMode = "json";
  let uriFlag: string | undefined;
  let positional: string | undefined;
  let context: string | undefined;
  let type: string | undefined;
  let deviceId: string | undefined;
  let offset: string | undefined;
  let position: string | undefined;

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
    if (token === "--uri") {
      uriFlag = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--uri=")) {
      uriFlag = token.slice("--uri=".length);
      continue;
    }
    if (token === "--context") {
      context = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--context=")) {
      context = token.slice("--context=".length);
      continue;
    }
    if (token === "--type") {
      type = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--type=")) {
      type = token.slice("--type=".length);
      continue;
    }
    if (token === "--device") {
      const value = args[i + 1];
      if (value === undefined || value === "") return err("[1/INVALID_ARGUMENT] --device requires a value");
      deviceId = value;
      i += 1;
      continue;
    }
    if (token.startsWith("--device=")) {
      const value = token.slice("--device=".length);
      if (value === "") return err("[1/INVALID_ARGUMENT] --device requires a value");
      deviceId = value;
      continue;
    }
    if (token === "--offset") {
      offset = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--offset=")) {
      offset = token.slice("--offset=".length);
      continue;
    }
    if (token === "--position") {
      position = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--position=")) {
      position = token.slice("--position=".length);
      continue;
    }
    if (!token.startsWith("--") && positional === undefined) {
      positional = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }

  const uriOrTarget = uriFlag ?? positional;
  return ok({
    mode,
    input: {
      ...(uriOrTarget !== undefined ? { uriOrTarget } : {}),
      ...(context !== undefined ? { context } : {}),
      ...(type !== undefined ? { type } : {}),
      ...(deviceId !== undefined ? { deviceId } : {}),
      ...(offset !== undefined ? { offset } : {}),
      ...(position !== undefined ? { position } : {}),
    },
  });
}

function parseQueueAddArgs(
  args: readonly string[],
): Result<{ readonly mode: OutputMode; readonly input: QueueAddInput }, string> {
  let mode: OutputMode = "json";
  let target: string | undefined;
  let type: string | undefined;
  let deviceId: string | undefined;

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
    if (token === "--type") {
      type = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--type=")) {
      type = token.slice("--type=".length);
      continue;
    }
    if (token === "--device") {
      const value = args[i + 1];
      if (value === undefined || value === "") return err("[1/INVALID_ARGUMENT] --device requires a value");
      deviceId = value;
      i += 1;
      continue;
    }
    if (token.startsWith("--device=")) {
      const value = token.slice("--device=".length);
      if (value === "") return err("[1/INVALID_ARGUMENT] --device requires a value");
      deviceId = value;
      continue;
    }
    if (!token.startsWith("--") && target === undefined) {
      target = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
  }

  return ok({
    mode,
    input: {
      ...(target !== undefined ? { input: target } : {}),
      ...(type !== undefined ? { type } : {}),
      ...(deviceId !== undefined ? { deviceId } : {}),
    },
  });
}

/** Domain command running `play` (`PUT /me/player/play`) with unified Entity Reference resolution and enrichment. */
export const playCmd: Command = {
  kind: "domain",
  usage:
    "play [<input>] [--uri <uri>] [--context <uri>] [--type <type>] [--device <id>] [--offset <n>] [--position <ms>] [--text[=true|false]]",
  summary: "start or resume playback across tracks, episodes, containers, and search queries",
  run: async (args, world) => {
    const parsedArgs = parsePlayArgs(args);
    if (!parsedArgs.ok) return parsedArgs;

    const validated = validatePlayInput(parsedArgs.value.input);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    if (validated.value.kind === "resume") {
      const started = await world.spotifyApi.startPlayback({
        ...(validated.value.deviceId !== undefined ? { deviceId: validated.value.deviceId } : {}),
        ...(validated.value.positionMs !== undefined ? { positionMs: validated.value.positionMs } : {}),
      });
      if (!started.ok) return err(formatPlaybackError(started.error));
      return ok(formatPlayResult({ status: "playing" }, parsedArgs.value.mode));
    }

    const target = validated.value;
    let uri: string;
    let resolvedType: PlayTargetType;
    let lookupId: string | undefined;
    let items: readonly ItemSummary[] | undefined;
    let searched: readonly ResolvedMatch[] | undefined;

    switch (target.ref.kind) {
      case "query": {
        const searchRes = await world.spotifyApi.searchTopItem(target.ref.query, target.searchType);
        if (!searchRes.ok) return err(formatPlaybackError(searchRes.error));
        if (searchRes.value === undefined) {
          return err(`[3/NOT_FOUND] No ${target.searchType} found matching "${target.ref.query}"`);
        }
        const match = searchRes.value;
        resolvedType = match.type;
        uri = `spotify:${match.type}:${match.id}`;
        items = [match];
        searched = [{ query: target.ref.query, match }];
        break;
      }
      case "uri": {
        if (target.ref.type === "audiobook") {
          return err("[1/INVALID_ARGUMENT] Cannot play audiobook URI directly");
        }
        resolvedType = target.ref.type;
        uri = target.ref.uri;
        lookupId = target.ref.id;
        break;
      }
      case "id": {
        resolvedType = target.searchType;
        uri = `spotify:${resolvedType}:${target.ref.id}`;
        lookupId = target.ref.id;
        break;
      }
      default:
        return target.ref satisfies never;
    }

    const request = buildPlayRequest(target, { uri, type: resolvedType });
    const started = await world.spotifyApi.startPlayback(request);
    if (!started.ok) return err(formatPlaybackError(started.error));

    const cache = createHarnessCacheSession(world);
    if (items !== undefined) {
      await cache.putMany(items);
    } else if (lookupId !== undefined) {
      const cached = await cache.get(resolvedType, lookupId);
      if (cached !== undefined) {
        items = [cached];
      } else {
        const lookedUp = await world.spotifyApi.lookupItemSummary(resolvedType, lookupId);
        if (lookedUp.ok && lookedUp.value !== undefined) {
          items = [lookedUp.value];
          await cache.put(lookedUp.value);
        }
      }
    }
    await cache.flush();

    return ok(
      formatPlayResult(
        {
          status: "playing",
          uri,
          ...(items !== undefined ? { items } : {}),
          ...(searched !== undefined ? { searched } : {}),
        },
        parsedArgs.value.mode,
      ),
    );
  },
};

/** Domain command running `add to queue` (`POST /me/player/queue`) for tracks and episodes with enrichment. */
export const queueAddCmd: Command = {
  kind: "domain",
  usage: "queue-add <input> [--type <track|episode>] [--device <id>] [--text[=true|false]]",
  summary: "append a track or episode to the playback queue with consistent enrichment",
  run: async (args, world) => {
    const parsedArgs = parseQueueAddArgs(args);
    if (!parsedArgs.ok) return parsedArgs;

    const validated = validateQueueAddInput(parsedArgs.value.input);
    if (!validated.ok) return err(formatPlaybackError(validated.error));

    const target = validated.value;
    let uri: string;
    let resolvedType: "track" | "episode";
    let lookupId: string | undefined;
    let items: readonly ItemSummary[] | undefined;
    let searched: readonly ResolvedMatch[] | undefined;

    switch (target.ref.kind) {
      case "query": {
        const searchRes = await world.spotifyApi.searchTopItem(target.ref.query, target.searchType);
        if (!searchRes.ok) return err(formatPlaybackError(searchRes.error));
        if (searchRes.value === undefined) {
          return err(`[3/NOT_FOUND] No ${target.searchType} found matching "${target.ref.query}"`);
        }
        const match = searchRes.value;
        resolvedType = target.searchType;
        uri = `spotify:${match.type}:${match.id}`;
        items = [match];
        searched = [{ query: target.ref.query, match }];
        break;
      }
      case "uri": {
        if (target.ref.type !== "track" && target.ref.type !== "episode") {
          return err(`[1/INVALID_ARGUMENT] queue add only supports track and episode URIs, got ${target.ref.type}`);
        }
        resolvedType = target.ref.type;
        uri = target.ref.uri;
        lookupId = target.ref.id;
        break;
      }
      case "id": {
        resolvedType = target.searchType;
        uri = `spotify:${resolvedType}:${target.ref.id}`;
        lookupId = target.ref.id;
        break;
      }
      default:
        return target.ref satisfies never;
    }

    const added = await world.spotifyApi.addToQueue({
      uri,
      ...(target.deviceId !== undefined ? { deviceId: target.deviceId } : {}),
    });
    if (!added.ok) return err(formatPlaybackError(added.error));

    const cache = createHarnessCacheSession(world);
    if (items !== undefined) {
      await cache.putMany(items);
    } else if (lookupId !== undefined) {
      const cached = await cache.get(resolvedType, lookupId);
      if (cached !== undefined) {
        items = [cached];
      } else {
        const lookedUp = await world.spotifyApi.lookupItemSummary(resolvedType, lookupId);
        if (lookedUp.ok && lookedUp.value !== undefined) {
          items = [lookedUp.value];
          await cache.put(lookedUp.value);
        }
      }
    }
    await cache.flush();

    return ok(
      formatQueueAddResult(
        {
          status: "added_to_queue",
          uri,
          ...(items !== undefined ? { items } : {}),
          ...(searched !== undefined ? { searched } : {}),
        },
        parsedArgs.value.mode,
      ),
    );
  },
};
