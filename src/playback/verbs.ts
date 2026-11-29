import { z } from "zod";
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
  type Queue,
  RECENT_LIMIT_MAX,
  RECENT_LIMIT_MIN,
  type RecentQuery,
  type RecentQueryInput,
  type RepeatState,
  type TrackItem,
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
