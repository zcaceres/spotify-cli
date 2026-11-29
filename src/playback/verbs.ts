import { z } from "zod";
import { parseEntityReference } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import {
  type CurrentlyPlaying,
  type CurrentlyPlayingType,
  type Device,
  type EpisodeItem,
  type PlayableItem,
  type PlaybackContext,
  type PlaybackError,
  type PlaybackState,
  type PlayHistory,
  type PlayInput,
  type PlayRequest,
  type PlayTargetType,
  type Queue,
  type QueueAddInput,
  type QueueTargetType,
  RECENT_LIMIT_MAX,
  RECENT_LIMIT_MIN,
  type RecentQuery,
  type RecentQueryInput,
  type RepeatRequest,
  type RepeatState,
  type SeekRequest,
  type ShuffleRequest,
  type TrackItem,
  type TransferRequest,
  type ValidatedPlayInput,
  type ValidatedQueueAddInput,
  type VolumeRequest,
} from "./nouns.ts";

const STRICT_INT_RE = /^-?\d+$/;

const RawDeviceSchema = z.object({
  id: z.string().nullable(),
  name: z.string(),
  type: z.string(),
  is_active: z.boolean(),
  is_restricted: z.boolean(),
  volume_percent: z.number().nullable(),
});

const RawTrackSchema = z.object({
  type: z.literal("track").optional(),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({ name: z.string() }),
  duration_ms: z.number(),
});

const RawEpisodeSchema = z.object({
  type: z.literal("episode"),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  show: z.object({ name: z.string() }),
  duration_ms: z.number(),
});

const RawPlayableItemSchema = z.union([RawEpisodeSchema, RawTrackSchema]);

const RawContextSchema = z.object({
  type: z.string(),
  uri: z.string(),
});

const RawCurrentlyPlayingTypeSchema: z.ZodType<CurrentlyPlayingType> = z.enum(["track", "episode", "ad", "unknown"]);

const RawRepeatStateSchema: z.ZodType<RepeatState> = z.enum(["off", "track", "context"]);

const RawPlaybackStateSchema = z.object({
  device: RawDeviceSchema,
  repeat_state: RawRepeatStateSchema,
  shuffle_state: z.boolean(),
  progress_ms: z.number().nullable(),
  is_playing: z.boolean(),
  currently_playing_type: RawCurrentlyPlayingTypeSchema,
  item: RawPlayableItemSchema.nullable(),
  context: RawContextSchema.nullable().optional(),
});

const RawCurrentlyPlayingSchema = z.object({
  progress_ms: z.number().nullable().optional(),
  is_playing: z.boolean(),
  currently_playing_type: RawCurrentlyPlayingTypeSchema,
  item: RawPlayableItemSchema.nullable().optional(),
  context: RawContextSchema.nullable().optional(),
});

const RawDevicesResponseSchema = z.object({
  devices: z.array(RawDeviceSchema),
});

const RawQueueResponseSchema = z.object({
  currently_playing: RawPlayableItemSchema.nullable(),
  queue: z.array(RawPlayableItemSchema),
});

const RawPlayHistoryResponseSchema = z.object({
  items: z.array(
    z.object({
      played_at: z.string(),
      track: RawTrackSchema,
    }),
  ),
});

function parseStrictInt(raw: string): number | undefined {
  if (!STRICT_INT_RE.test(raw)) return undefined;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) return undefined;
  return parsed;
}

function normalizeTrack(raw: z.infer<typeof RawTrackSchema>): TrackItem {
  return {
    type: "track",
    id: raw.id,
    uri: raw.uri,
    name: raw.name,
    artists: raw.artists.map((artist) => artist.name),
    album: raw.album.name,
    duration_ms: raw.duration_ms,
  };
}

function normalizeEpisode(raw: z.infer<typeof RawEpisodeSchema>): EpisodeItem {
  return {
    type: "episode",
    id: raw.id,
    uri: raw.uri,
    name: raw.name,
    show: raw.show.name,
    duration_ms: raw.duration_ms,
  };
}

function normalizePlayableItem(raw: z.infer<typeof RawPlayableItemSchema>): PlayableItem {
  if (raw.type === "episode") {
    return normalizeEpisode(raw);
  }
  return normalizeTrack(raw);
}

function normalizeContext(raw: z.infer<typeof RawContextSchema> | null | undefined): PlaybackContext | undefined {
  if (!raw) return undefined;
  return { type: raw.type, uri: raw.uri };
}

/**
 * Validate query flags for `recent` (`--limit 1..50`, non-negative `--after`/`--before`, mutually exclusive cursors;
 * D13, D30, I7).
 *
 * @param input - Raw CLI flag values.
 * @returns Validated {@link RecentQuery} or `INVALID_ARGUMENT` error.
 */
export function validateRecentQuery(input: RecentQueryInput): Result<RecentQuery, PlaybackError> {
  if (input.after !== undefined && input.before !== undefined) {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: "Cannot specify both --after and --before",
    });
  }

  let limit: number | undefined;
  if (input.limit !== undefined) {
    const parsed = parseStrictInt(input.limit);
    if (parsed === undefined || parsed < RECENT_LIMIT_MIN || parsed > RECENT_LIMIT_MAX) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: `--limit must be an integer between ${RECENT_LIMIT_MIN} and ${RECENT_LIMIT_MAX}`,
      });
    }
    limit = parsed;
  }

  let after: number | undefined;
  if (input.after !== undefined) {
    const parsed = parseStrictInt(input.after);
    if (parsed === undefined || parsed < 0) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--after must be a non-negative integer",
      });
    }
    after = parsed;
  }

  let before: number | undefined;
  if (input.before !== undefined) {
    const parsed = parseStrictInt(input.before);
    if (parsed === undefined || parsed < 0) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--before must be a non-negative integer",
      });
    }
    before = parsed;
  }

  return ok({
    ...(limit !== undefined ? { limit } : {}),
    ...(after !== undefined ? { after } : {}),
    ...(before !== undefined ? { before } : {}),
  });
}

/**
 * Parse raw `GET /me/player` output (`undefined` on HTTP `204` or JSON payload) into {@link PlaybackState}
 * (D2, D5, D28, I2).
 *
 * @param raw - Raw response payload (`undefined` for `204 No Content`).
 * @returns Validated {@link PlaybackState} or `API_ERROR`.
 */
export function parsePlaybackState(raw: unknown): Result<PlaybackState, PlaybackError> {
  if (raw === undefined) {
    return ok({ status: "not_playing" });
  }
  const parsed = RawPlaybackStateSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      exitCode: 3,
      code: "API_ERROR",
      message: "Invalid playback state response from Spotify",
    });
  }
  const d = parsed.data;
  const context = normalizeContext(d.context);
  return ok({
    status: d.is_playing ? "playing" : "paused",
    is_playing: d.is_playing,
    currently_playing_type: d.currently_playing_type,
    progress_ms: d.progress_ms,
    item: d.item ? normalizePlayableItem(d.item) : null,
    device: {
      id: d.device.id,
      name: d.device.name,
      type: d.device.type,
      is_active: d.device.is_active,
      is_restricted: d.device.is_restricted,
      volume_percent: d.device.volume_percent,
    },
    shuffle_state: d.shuffle_state,
    repeat_state: d.repeat_state,
    ...(context !== undefined ? { context } : {}),
  });
}

/**
 * Parse raw `GET /me/player/currently-playing` output (`undefined` on HTTP `204` or JSON payload) into
 * {@link CurrentlyPlaying} (D2, D5, D28, I2).
 *
 * @param raw - Raw response payload (`undefined` for `204 No Content`).
 * @returns Validated {@link CurrentlyPlaying} or `API_ERROR`.
 */
export function parseCurrentlyPlaying(raw: unknown): Result<CurrentlyPlaying, PlaybackError> {
  if (raw === undefined) {
    return ok({ status: "not_playing" });
  }
  const parsed = RawCurrentlyPlayingSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      exitCode: 3,
      code: "API_ERROR",
      message: "Invalid currently playing response from Spotify",
    });
  }
  const d = parsed.data;
  const context = normalizeContext(d.context);
  return ok({
    status: d.is_playing ? "playing" : "paused",
    is_playing: d.is_playing,
    currently_playing_type: d.currently_playing_type,
    progress_ms: d.progress_ms ?? null,
    item: d.item ? normalizePlayableItem(d.item) : null,
    ...(context !== undefined ? { context } : {}),
  });
}

/**
 * Parse raw `GET /me/player/devices` JSON into a list of {@link Device} entries (D5, I2).
 *
 * @param raw - Raw response payload.
 * @returns Validated device list or `API_ERROR`.
 */
export function parseDevices(raw: unknown): Result<readonly Device[], PlaybackError> {
  const parsed = RawDevicesResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      exitCode: 3,
      code: "API_ERROR",
      message: "Invalid devices response from Spotify",
    });
  }
  return ok(
    parsed.data.devices.map((d) => ({
      id: d.id,
      name: d.name,
      type: d.type,
      is_active: d.is_active,
      is_restricted: d.is_restricted,
      volume_percent: d.volume_percent,
    })),
  );
}

/**
 * Parse raw `GET /me/player/queue` JSON into {@link Queue}, supporting tracks and episodes (D2, D5, I2).
 *
 * @param raw - Raw response payload.
 * @returns Validated {@link Queue} or `API_ERROR`.
 */
export function parseQueue(raw: unknown): Result<Queue, PlaybackError> {
  const parsed = RawQueueResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      exitCode: 3,
      code: "API_ERROR",
      message: "Invalid queue response from Spotify",
    });
  }
  return ok({
    currently_playing: parsed.data.currently_playing ? normalizePlayableItem(parsed.data.currently_playing) : null,
    queue: parsed.data.queue.map(normalizePlayableItem),
  });
}

/**
 * Parse raw `GET /me/player/recently-played` JSON into {@link PlayHistory} preserving `played_at` (D5, I2).
 *
 * @param raw - Raw response payload.
 * @returns Validated {@link PlayHistory} or `API_ERROR`.
 */
export function parsePlayHistory(raw: unknown): Result<PlayHistory, PlaybackError> {
  const parsed = RawPlayHistoryResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      exitCode: 3,
      code: "API_ERROR",
      message: "Invalid play history response from Spotify",
    });
  }
  return ok({
    items: parsed.data.items.map((entry) => ({
      played_at: entry.played_at,
      track: normalizeTrack(entry.track),
    })),
  });
}

const RawSpotifyErrorSchema = z.object({
  error: z.object({
    message: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
  }),
});

/**
 * Validate `seek <ms>` position and optional target device (D13, D30, I7).
 *
 * @param positionRaw - Raw positional milliseconds string.
 * @param deviceId - Optional target device ID.
 * @returns Validated {@link SeekRequest} or `INVALID_ARGUMENT`.
 */
export function validateSeek(positionRaw: string | undefined, deviceId?: string): Result<SeekRequest, PlaybackError> {
  if (positionRaw === undefined || positionRaw === "") {
    return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify seek <ms>" });
  }
  const parsed = parseStrictInt(positionRaw);
  if (parsed === undefined || parsed < 0) {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: "Seek position must be a non-negative integer",
    });
  }
  return ok({
    positionMs: parsed,
    ...(deviceId !== undefined ? { deviceId } : {}),
  });
}

/**
 * Validate `volume <0-100>` percentage and optional target device (D13, D30, I7).
 *
 * @param volumeRaw - Raw positional volume string.
 * @param deviceId - Optional target device ID.
 * @returns Validated {@link VolumeRequest} or `INVALID_ARGUMENT`.
 */
export function validateVolume(volumeRaw: string | undefined, deviceId?: string): Result<VolumeRequest, PlaybackError> {
  if (volumeRaw === undefined || volumeRaw === "") {
    return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify volume <0-100>" });
  }
  const parsed = parseStrictInt(volumeRaw);
  if (parsed === undefined || parsed < 0 || parsed > 100) {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: "Volume must be an integer between 0 and 100",
    });
  }
  return ok({
    volumePercent: parsed,
    ...(deviceId !== undefined ? { deviceId } : {}),
  });
}

/**
 * Validate `shuffle <on|off>` mode and optional target device (D13, D30).
 *
 * @param stateRaw - Raw positional shuffle string (`"on"` or `"off"`).
 * @param deviceId - Optional target device ID.
 * @returns Validated {@link ShuffleRequest} or `INVALID_ARGUMENT`.
 */
export function validateShuffle(
  stateRaw: string | undefined,
  deviceId?: string,
): Result<ShuffleRequest, PlaybackError> {
  if (stateRaw !== "on" && stateRaw !== "off") {
    return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify shuffle <on|off>" });
  }
  return ok({
    state: stateRaw === "on",
    ...(deviceId !== undefined ? { deviceId } : {}),
  });
}

/**
 * Validate `repeat <off|track|context>` mode and optional target device (D13, D30).
 *
 * @param stateRaw - Raw positional repeat string.
 * @param deviceId - Optional target device ID.
 * @returns Validated {@link RepeatRequest} or `INVALID_ARGUMENT`.
 */
export function validateRepeat(stateRaw: string | undefined, deviceId?: string): Result<RepeatRequest, PlaybackError> {
  if (stateRaw !== "off" && stateRaw !== "track" && stateRaw !== "context") {
    return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify repeat <off|track|context>" });
  }
  return ok({
    state: stateRaw,
    ...(deviceId !== undefined ? { deviceId } : {}),
  });
}

/**
 * Validate `transfer <device_id> [--play[=true|false]]` arguments (D13, D30, I7).
 *
 * @param deviceId - Raw target device ID.
 * @param playFlag - Raw `--play` flag value (`undefined` if omitted, `""` or `"true"` for `true`, `"false"` for `false`).
 * @returns Validated {@link TransferRequest} or `INVALID_ARGUMENT`.
 */
export function validateTransfer(
  deviceId: string | undefined,
  playFlag?: string,
): Result<TransferRequest, PlaybackError> {
  const trimmed = deviceId?.trim() ?? "";
  if (trimmed === "") {
    return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify transfer <device_id>" });
  }
  if (playFlag === undefined) {
    return ok({ deviceId: trimmed });
  }
  if (playFlag === "" || playFlag === "true") {
    return ok({ deviceId: trimmed, play: true });
  }
  if (playFlag === "false") {
    return ok({ deviceId: trimmed, play: false });
  }
  return err({
    exitCode: 1,
    code: "INVALID_ARGUMENT",
    message: `Invalid value for --play: ${playFlag}`,
  });
}

/**
 * Classify a non-2xx Spotify playback HTTP error, mapping `NO_ACTIVE_DEVICE` (`404`) and `PREMIUM_REQUIRED` (`403`)
 * to dedicated error codes while preserving `NOT_FOUND`, `FORBIDDEN`, and `API_ERROR` (D9, D13, D29).
 *
 * @param status - HTTP status code returned by Spotify.
 * @param body - Raw parsed JSON error body (if any).
 * @param path - Endpoint path for fallback error messages.
 * @returns Structured {@link PlaybackError}.
 */
export function classifyPlaybackError(status: number, body: unknown, path: string): PlaybackError {
  const parsed = RawSpotifyErrorSchema.safeParse(body);
  const message = parsed.success ? parsed.data.error.message : undefined;
  const reason = parsed.success ? parsed.data.error.reason : undefined;

  if (status === 404 && reason === "NO_ACTIVE_DEVICE") {
    return {
      exitCode: 3,
      code: "NO_ACTIVE_DEVICE",
      message: message ?? "No active device found",
    };
  }
  if (status === 403 && reason === "PREMIUM_REQUIRED") {
    return {
      exitCode: 3,
      code: "PREMIUM_REQUIRED",
      message: message ?? "Spotify Premium required",
    };
  }
  if (status === 404) {
    return {
      exitCode: 3,
      code: "NOT_FOUND",
      message: message ?? `Spotify API error 404: ${path}`,
    };
  }
  if (status === 403) {
    return {
      exitCode: 3,
      code: "FORBIDDEN",
      message: message ?? `Spotify API error 403: ${path}`,
    };
  }
  return {
    exitCode: 3,
    code: "API_ERROR",
    message: message ?? `Spotify API error ${status}: ${path}`,
  };
}

const PLAY_TARGET_TYPES: readonly PlayTargetType[] = ["track", "album", "artist", "playlist", "show", "episode"];
const CONTAINER_TYPES: readonly PlayTargetType[] = ["album", "playlist", "artist", "show"];

function isPlayTargetType(value: string): value is PlayTargetType {
  return PLAY_TARGET_TYPES.some((t) => t === value);
}

function isContainerType(value: PlayTargetType): boolean {
  return CONTAINER_TYPES.some((t) => t === value);
}

/**
 * Validate `play` arguments, flags, target reference, and context constraints (D7, D25, D30, I3, I7).
 *
 * @param input - Raw `play` CLI arguments and flags.
 * @returns Validated {@link ValidatedPlayInput} or `INVALID_ARGUMENT`.
 */
export function validatePlayInput(input: PlayInput): Result<ValidatedPlayInput, PlaybackError> {
  if (input.uriOrTarget !== undefined && input.context !== undefined) {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: "Cannot specify both a target URI and --context",
    });
  }

  let offset: number | undefined;
  if (input.offset !== undefined) {
    const parsed = parseStrictInt(input.offset);
    if (parsed === undefined || parsed < 0) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--offset must be a non-negative integer",
      });
    }
    offset = parsed;
  }

  let positionMs: number | undefined;
  if (input.position !== undefined) {
    const parsed = parseStrictInt(input.position);
    if (parsed === undefined || parsed < 0) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--position must be a non-negative integer",
      });
    }
    positionMs = parsed;
  }

  const rawTarget = input.context ?? input.uriOrTarget;
  if (rawTarget === undefined) {
    if (offset !== undefined) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--offset requires a target URI or --context",
      });
    }
    if (input.type !== undefined) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--type requires a target to play",
      });
    }
    return ok({
      kind: "resume",
      ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
      ...(positionMs !== undefined ? { positionMs } : {}),
    });
  }

  let searchType: PlayTargetType = "track";
  if (input.type !== undefined) {
    if (!isPlayTargetType(input.type)) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: `Invalid --type: ${input.type}. Must be one of: track, album, artist, playlist, show, episode`,
      });
    }
    searchType = input.type;
  }

  const parsedRef = parseEntityReference(rawTarget);
  if (!parsedRef.ok) {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: parsedRef.error,
    });
  }

  const ref = parsedRef.value;
  if (ref.kind === "uri" && ref.type === "audiobook") {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: "Cannot play audiobook URI directly",
    });
  }

  const explicitContext = input.context !== undefined;
  if (explicitContext) {
    if (ref.kind === "uri" && (ref.type === "track" || ref.type === "episode")) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--context requires an album, playlist, artist, or show URI",
      });
    }
    if ((ref.kind === "id" || ref.kind === "query") && !isContainerType(searchType)) {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--context with a bare ID or query requires --type album, playlist, artist, or show",
      });
    }
  }

  return ok({
    kind: "target",
    ref,
    searchType,
    explicitContext,
    ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
    ...(offset !== undefined ? { offset } : {}),
    ...(positionMs !== undefined ? { positionMs } : {}),
  });
}

/**
 * Build an outbound {@link PlayRequest} for `PUT /me/player/play`, routing single items (`track`, `episode`) to
 * `uris` and container types (`album`, `playlist`, `artist`, `show`) to `contextUri` (D25).
 *
 * @param validated - Validated target input.
 * @param resolved - Resolved canonical URI and entity type.
 * @returns Outbound {@link PlayRequest}.
 */
export function buildPlayRequest(
  validated: Extract<ValidatedPlayInput, { readonly kind: "target" }>,
  resolved: { readonly uri: string; readonly type: PlayTargetType },
): PlayRequest {
  const targetField = isContainerType(resolved.type) ? { contextUri: resolved.uri } : { uris: [resolved.uri] };
  return {
    ...targetField,
    ...(validated.deviceId !== undefined ? { deviceId: validated.deviceId } : {}),
    ...(validated.offset !== undefined ? { offset: { position: validated.offset } } : {}),
    ...(validated.positionMs !== undefined ? { positionMs: validated.positionMs } : {}),
  };
}

/**
 * Validate `queue add` target input and `--type`, accepting `track` and `episode` while rejecting containers and
 * malformed references client-side (D7, D26, I3).
 *
 * @param input - Raw `queue add` arguments and flags.
 * @returns Validated {@link ValidatedQueueAddInput} or `INVALID_ARGUMENT`.
 */
export function validateQueueAddInput(input: QueueAddInput): Result<ValidatedQueueAddInput, PlaybackError> {
  if (input.input === undefined || input.input.trim() === "") {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: "Usage: spotify queue add <uri>",
    });
  }

  let searchType: QueueTargetType = "track";
  if (input.type !== undefined) {
    if (input.type !== "track" && input.type !== "episode") {
      return err({
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: `Invalid --type for queue add: ${input.type}. Must be track or episode`,
      });
    }
    searchType = input.type;
  }

  const parsedRef = parseEntityReference(input.input);
  if (!parsedRef.ok) {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: parsedRef.error,
    });
  }

  const ref = parsedRef.value;
  if (ref.kind === "uri" && ref.type !== "track" && ref.type !== "episode") {
    return err({
      exitCode: 1,
      code: "INVALID_ARGUMENT",
      message: `queue add only supports track and episode URIs, got ${ref.type}`,
    });
  }

  return ok({
    ref,
    searchType,
    ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
  });
}
