/**
 * CLI command handlers for playback control (`player state`, `now`, `play`, `pause`, `next`, `prev`, `seek`,
 * `volume`, `shuffle`, `repeat`, `queue`, `queue add`, `devices`, `transfer`, `recent`).
 *
 * Delegates all domain rules to `src/playback/` verbs and wires the real Spotify Web API playback adapter at the edge.
 *
 * @module
 */

import { apiError, argsError, ErrorCode, type SpotifyCliError } from "../errors.js";
import {
  type CreateCacheSession,
  createRealCacheSessionFactory,
  enrichItemsWithCache,
} from "../integrations/local-store/real-cache.ts";
import { createRealSpotifyPlayback, type RealSpotifyPlayback } from "../integrations/spotify-api/real-playback.ts";
import { output as defaultOutput } from "../output.js";
import type { PlaybackError, PlayTargetType } from "../playback/nouns.ts";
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
} from "../playback/verbs.ts";
import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";
import type { CommandHandler } from "./index.js";
import { rejectExtraPositionals, rejectUnsupportedFlags } from "./shared.ts";

/** Injectable runtime dependencies for {@link createPlaybackCommands}. */
export interface PlaybackCommandDeps {
  /** Spotify Web API playback port implementation. */
  readonly playback: RealSpotifyPlayback;
  /** Structured CLI output sink (defaults to {@link defaultOutput}). */
  readonly writeOutput: (data: unknown) => void;
  /** Per-command Metadata Cache session factory (defaults to real `~/.spotify-cli/cache.json`). */
  readonly createCacheSession?: CreateCacheSession;
}

/** Set of playback CLI command handlers produced by {@link createPlaybackCommands}. */
export interface PlaybackCommands {
  /** Handles `spotify player state`. */
  readonly playerStateCommand: CommandHandler;
  /** Handles `spotify now` / `spotify player now`. */
  readonly nowCommand: CommandHandler;
  /** Handles `spotify play` / `spotify player play`. */
  readonly playCommand: CommandHandler;
  /** Handles `spotify pause` / `spotify player pause`. */
  readonly pauseCommand: CommandHandler;
  /** Handles `spotify next` / `spotify player next`. */
  readonly nextCommand: CommandHandler;
  /** Handles `spotify prev` / `spotify player prev`. */
  readonly prevCommand: CommandHandler;
  /** Handles `spotify seek` / `spotify player seek`. */
  readonly seekCommand: CommandHandler;
  /** Handles `spotify volume` / `spotify player volume`. */
  readonly volumeCommand: CommandHandler;
  /** Handles `spotify shuffle` / `spotify player shuffle`. */
  readonly shuffleCommand: CommandHandler;
  /** Handles `spotify repeat` / `spotify player repeat`. */
  readonly repeatCommand: CommandHandler;
  /** Handles `spotify queue` / `spotify player queue`. */
  readonly queueCommand: CommandHandler;
  /** Handles `spotify queue add` / `spotify player queue add`. */
  readonly queueAddCommand: CommandHandler;
  /** Handles `spotify devices` / `spotify player devices`. */
  readonly devicesCommand: CommandHandler;
  /** Handles `spotify transfer` / `spotify player transfer`. */
  readonly transferCommand: CommandHandler;
  /** Handles `spotify recent` / `spotify player recent`. */
  readonly recentCommand: CommandHandler;
}

function playbackErrorToCli(error: PlaybackError): SpotifyCliError {
  if (error.exitCode === 1) {
    return argsError(error.message, ErrorCode.INVALID_ARGUMENT);
  }
  switch (error.code) {
    case "NO_ACTIVE_DEVICE":
      return apiError(error.message, { code: ErrorCode.NO_ACTIVE_DEVICE });
    case "PREMIUM_REQUIRED":
      return apiError(error.message, { code: ErrorCode.PREMIUM_REQUIRED });
    case "NOT_FOUND":
      return apiError(error.message, { code: ErrorCode.NOT_FOUND });
    case "FORBIDDEN":
      return apiError(error.message, { code: ErrorCode.FORBIDDEN });
    case "API_ERROR":
      return apiError(error.message, { code: ErrorCode.API_ERROR });
    case "INVALID_ARGUMENT":
      return argsError(error.message, ErrorCode.INVALID_ARGUMENT);
    default:
      return error.code satisfies never;
  }
}

function optionalDevice(flags: Record<string, string>): string | undefined {
  const value = flags.device;
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed === "") {
    throw argsError("--device requires a value", ErrorCode.INVALID_ARGUMENT);
  }
  return trimmed;
}

/**
 * Create playback CLI command handlers backed by `src/playback/` domain verbs and injectable ports (D6, D12, D13, D25, D26, D28, D29).
 *
 * @param deps - Playback port adapter and output sink.
 * @returns Bound {@link PlaybackCommands}.
 */
export function createPlaybackCommands(deps: PlaybackCommandDeps): PlaybackCommands {
  const makeCacheSession: CreateCacheSession = deps.createCacheSession ?? createRealCacheSessionFactory();
  const playerStateCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    const fetched = await deps.playback.getPlaybackState();
    if (!fetched.ok) throw playbackErrorToCli(fetched.error);
    const parsed = parsePlaybackState(fetched.value);
    if (!parsed.ok) throw playbackErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const nowCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    const fetched = await deps.playback.getCurrentlyPlaying();
    if (!fetched.ok) throw playbackErrorToCli(fetched.error);
    const parsed = parseCurrentlyPlaying(fetched.value);
    if (!parsed.ok) throw playbackErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const playCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["uri", "context", "type", "device", "offset", "position"]));
    rejectExtraPositionals(args.positional, args.flags.uri !== undefined ? 0 : 1);
    const uriOrTarget = args.flags.uri ?? args.positional[0];
    const deviceId = optionalDevice(args.flags);
    const validated = validatePlayInput({
      ...(uriOrTarget !== undefined ? { uriOrTarget } : {}),
      ...(args.flags.context !== undefined ? { context: args.flags.context } : {}),
      ...(args.flags.type !== undefined ? { type: args.flags.type } : {}),
      ...(deviceId !== undefined ? { deviceId } : {}),
      ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      ...(args.flags.position !== undefined ? { position: args.flags.position } : {}),
    });
    if (!validated.ok) throw playbackErrorToCli(validated.error);

    if (validated.value.kind === "resume") {
      const started = await deps.playback.startPlayback({
        ...(validated.value.deviceId !== undefined ? { deviceId: validated.value.deviceId } : {}),
        ...(validated.value.positionMs !== undefined ? { positionMs: validated.value.positionMs } : {}),
      });
      if (!started.ok) throw playbackErrorToCli(started.error);
      deps.writeOutput({ status: "playing" });
      return;
    }

    const target = validated.value;
    let uri: string;
    let resolvedType: PlayTargetType;
    let lookupId: string | undefined;
    let items: readonly ItemSummary[] | undefined;
    let searched: readonly ResolvedMatch[] | undefined;

    switch (target.ref.kind) {
      case "query": {
        const found = await deps.playback.searchTopItem(target.ref.query, target.searchType);
        if (!found.ok) throw playbackErrorToCli(found.error);
        if (found.value === undefined) {
          throw apiError(`No ${target.searchType} found matching "${target.ref.query}"`, { code: ErrorCode.NOT_FOUND });
        }
        const match = found.value;
        resolvedType = match.type;
        uri = `spotify:${match.type}:${match.id}`;
        items = [match];
        searched = [{ query: target.ref.query, match }];
        break;
      }
      case "uri": {
        if (target.ref.type === "audiobook") {
          throw argsError("Cannot play audiobook URI directly", ErrorCode.INVALID_ARGUMENT);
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
    const started = await deps.playback.startPlayback(request);
    if (!started.ok) throw playbackErrorToCli(started.error);

    const cache = makeCacheSession(args.noCache === true);
    const enrichedTarget =
      items?.[0] !== undefined
        ? [{ type: resolvedType, id: items[0].id, summary: items[0] }]
        : lookupId !== undefined
          ? [{ type: resolvedType, id: lookupId }]
          : [];
    items = await enrichItemsWithCache(cache, enrichedTarget, deps.playback.lookupItemSummary);

    deps.writeOutput({
      status: "playing",
      uri,
      ...(items !== undefined ? { items } : {}),
      ...(searched !== undefined ? { searched } : {}),
    });
  };

  const pauseCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 0);
    const deviceId = optionalDevice(args.flags);
    const res = await deps.playback.pausePlayback(deviceId);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "paused",
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const nextCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 0);
    const deviceId = optionalDevice(args.flags);
    const res = await deps.playback.skipToNext(deviceId);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "skipped_next",
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const prevCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 0);
    const deviceId = optionalDevice(args.flags);
    const res = await deps.playback.skipToPrevious(deviceId);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "skipped_previous",
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const seekCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 1);
    const deviceId = optionalDevice(args.flags);
    const validated = validateSeek(args.positional[0], deviceId);
    if (!validated.ok) throw playbackErrorToCli(validated.error);
    const res = await deps.playback.seekToPosition(validated.value);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "seeked",
      position_ms: validated.value.positionMs,
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const volumeCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 1);
    const deviceId = optionalDevice(args.flags);
    const validated = validateVolume(args.positional[0], deviceId);
    if (!validated.ok) throw playbackErrorToCli(validated.error);
    const res = await deps.playback.setVolume(validated.value);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "volume_set",
      volume: validated.value.volumePercent,
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const shuffleCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 1);
    const deviceId = optionalDevice(args.flags);
    const validated = validateShuffle(args.positional[0], deviceId);
    if (!validated.ok) throw playbackErrorToCli(validated.error);
    const res = await deps.playback.setShuffle(validated.value);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "shuffle_set",
      shuffle: validated.value.state,
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const repeatCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["device"]));
    rejectExtraPositionals(args.positional, 1);
    const deviceId = optionalDevice(args.flags);
    const validated = validateRepeat(args.positional[0], deviceId);
    if (!validated.ok) throw playbackErrorToCli(validated.error);
    const res = await deps.playback.setRepeat(validated.value);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "repeat_set",
      repeat: validated.value.state,
      ...(deviceId !== undefined ? { device_id: deviceId } : {}),
    });
  };

  const queueCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    const fetched = await deps.playback.getQueue();
    if (!fetched.ok) throw playbackErrorToCli(fetched.error);
    const parsed = parseQueue(fetched.value);
    if (!parsed.ok) throw playbackErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const queueAddCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["type", "device"]));
    rejectExtraPositionals(args.positional, 1);
    const deviceId = optionalDevice(args.flags);
    const validated = validateQueueAddInput({
      ...(args.positional[0] !== undefined ? { input: args.positional[0] } : {}),
      ...(args.flags.type !== undefined ? { type: args.flags.type } : {}),
      ...(deviceId !== undefined ? { deviceId } : {}),
    });
    if (!validated.ok) throw playbackErrorToCli(validated.error);

    const target = validated.value;
    let uri: string;
    let resolvedType: "track" | "episode";
    let lookupId: string | undefined;
    let items: readonly ItemSummary[] | undefined;
    let searched: readonly ResolvedMatch[] | undefined;

    switch (target.ref.kind) {
      case "query": {
        const found = await deps.playback.searchTopItem(target.ref.query, target.searchType);
        if (!found.ok) throw playbackErrorToCli(found.error);
        if (found.value === undefined) {
          throw apiError(`No ${target.searchType} found matching "${target.ref.query}"`, { code: ErrorCode.NOT_FOUND });
        }
        const match = found.value;
        resolvedType = target.searchType;
        uri = `spotify:${match.type}:${match.id}`;
        items = [match];
        searched = [{ query: target.ref.query, match }];
        break;
      }
      case "uri": {
        if (target.ref.type !== "track" && target.ref.type !== "episode") {
          throw argsError(
            `queue add only supports track and episode URIs, got ${target.ref.type}`,
            ErrorCode.INVALID_ARGUMENT,
          );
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

    const added = await deps.playback.addToQueue({
      uri,
      ...(deviceId !== undefined ? { deviceId } : {}),
    });
    if (!added.ok) throw playbackErrorToCli(added.error);

    const cache = makeCacheSession(args.noCache === true);
    const enrichedTarget =
      items?.[0] !== undefined
        ? [{ type: resolvedType, id: items[0].id, summary: items[0] }]
        : lookupId !== undefined
          ? [{ type: resolvedType, id: lookupId }]
          : [];
    items = await enrichItemsWithCache(cache, enrichedTarget, deps.playback.lookupItemSummary);

    deps.writeOutput({
      status: "added_to_queue",
      uri,
      ...(items !== undefined ? { items } : {}),
      ...(searched !== undefined ? { searched } : {}),
    });
  };

  const devicesCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    const fetched = await deps.playback.getDevices();
    if (!fetched.ok) throw playbackErrorToCli(fetched.error);
    const parsed = parseDevices(fetched.value);
    if (!parsed.ok) throw playbackErrorToCli(parsed.error);
    deps.writeOutput({ devices: parsed.value });
  };

  const transferCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["play"]));
    rejectExtraPositionals(args.positional, 1);
    const validated = validateTransfer(args.positional[0], args.flags.play);
    if (!validated.ok) throw playbackErrorToCli(validated.error);
    const res = await deps.playback.transferPlayback(validated.value);
    if (!res.ok) throw playbackErrorToCli(res.error);
    deps.writeOutput({
      status: "transferred",
      device_id: validated.value.deviceId,
      ...(validated.value.play !== undefined ? { play: validated.value.play } : {}),
    });
  };

  const recentCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "after", "before"]));
    rejectExtraPositionals(args.positional, 0);
    const validated = validateRecentQuery({
      ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
      ...(args.flags.after !== undefined ? { after: args.flags.after } : {}),
      ...(args.flags.before !== undefined ? { before: args.flags.before } : {}),
    });
    if (!validated.ok) throw playbackErrorToCli(validated.error);
    const fetched = await deps.playback.getRecentlyPlayed(validated.value);
    if (!fetched.ok) throw playbackErrorToCli(fetched.error);
    const parsed = parsePlayHistory(fetched.value);
    if (!parsed.ok) throw playbackErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  return {
    playerStateCommand,
    nowCommand,
    playCommand,
    pauseCommand,
    nextCommand,
    prevCommand,
    seekCommand,
    volumeCommand,
    shuffleCommand,
    repeatCommand,
    queueCommand,
    queueAddCommand,
    devicesCommand,
    transferCommand,
    recentCommand,
  };
}

const defaultPlaybackCommands = createPlaybackCommands({
  playback: createRealSpotifyPlayback(),
  writeOutput: defaultOutput,
});

/** Handles `spotify player state`. */
export const playerStateCommand: CommandHandler = defaultPlaybackCommands.playerStateCommand;
/** Handles `spotify now` / `spotify player now`. */
export const nowCommand: CommandHandler = defaultPlaybackCommands.nowCommand;
/** Handles `spotify play` / `spotify player play`. */
export const playCommand: CommandHandler = defaultPlaybackCommands.playCommand;
/** Handles `spotify pause` / `spotify player pause`. */
export const pauseCommand: CommandHandler = defaultPlaybackCommands.pauseCommand;
/** Handles `spotify next` / `spotify player next`. */
export const nextCommand: CommandHandler = defaultPlaybackCommands.nextCommand;
/** Handles `spotify prev` / `spotify player prev`. */
export const prevCommand: CommandHandler = defaultPlaybackCommands.prevCommand;
/** Handles `spotify seek` / `spotify player seek`. */
export const seekCommand: CommandHandler = defaultPlaybackCommands.seekCommand;
/** Handles `spotify volume` / `spotify player volume`. */
export const volumeCommand: CommandHandler = defaultPlaybackCommands.volumeCommand;
/** Handles `spotify shuffle` / `spotify player shuffle`. */
export const shuffleCommand: CommandHandler = defaultPlaybackCommands.shuffleCommand;
/** Handles `spotify repeat` / `spotify player repeat`. */
export const repeatCommand: CommandHandler = defaultPlaybackCommands.repeatCommand;
/** Handles `spotify queue` / `spotify player queue`. */
export const queueCommand: CommandHandler = defaultPlaybackCommands.queueCommand;
/** Handles `spotify queue add` / `spotify player queue add`. */
export const queueAddCommand: CommandHandler = defaultPlaybackCommands.queueAddCommand;
/** Handles `spotify devices` / `spotify player devices`. */
export const devicesCommand: CommandHandler = defaultPlaybackCommands.devicesCommand;
/** Handles `spotify transfer` / `spotify player transfer`. */
export const transferCommand: CommandHandler = defaultPlaybackCommands.transferCommand;
/** Handles `spotify recent` / `spotify player recent`. */
export const recentCommand: CommandHandler = defaultPlaybackCommands.recentCommand;
