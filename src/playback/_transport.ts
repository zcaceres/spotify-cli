/**
 * Internal transport, history-query validation, and Spotify playback error classification verbs for `src/playback/`.
 *
 * @internal
 * @module
 */

import { z } from "zod";
import { parseStrictInt } from "../shared/parse.ts";
import { err, ok, type Result } from "../shared/types.ts";
import {
  type PlaybackError,
  RECENT_LIMIT_MAX,
  RECENT_LIMIT_MIN,
  type RecentQuery,
  type RecentQueryInput,
  type RepeatRequest,
  type SeekRequest,
  type ShuffleRequest,
  type TransferRequest,
  type VolumeRequest,
} from "./nouns.ts";

const RawSpotifyErrorSchema = z.object({
  error: z.object({
    message: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
  }),
});

/**
 * Validate an optional non-negative base-10 integer flag string (D13, I7).
 *
 * @internal
 */
export function parseOptionalNonNegativeInt(
  raw: string | undefined,
  errorMessage: string,
): Result<number | undefined, PlaybackError> {
  if (raw === undefined) return ok(undefined);
  const parsed = parseStrictInt(raw);
  if (parsed === undefined || parsed < 0) {
    return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: errorMessage });
  }
  return ok(parsed);
}

/**
 * Validate query flags for `recent` (`--limit 1..50`, non-negative `--after`/`--before`, mutually exclusive cursors;
 * D13, I7).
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

  const after = parseOptionalNonNegativeInt(input.after, "--after must be a non-negative integer");
  if (!after.ok) return after;

  const before = parseOptionalNonNegativeInt(input.before, "--before must be a non-negative integer");
  if (!before.ok) return before;

  return ok({
    ...(limit !== undefined ? { limit } : {}),
    ...(after.value !== undefined ? { after: after.value } : {}),
    ...(before.value !== undefined ? { before: before.value } : {}),
  });
}

/**
 * Validate `seek <ms>` position and optional target device (D13, I7).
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
 * Validate `volume <0-100>` percentage and optional target device (D13, I7).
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
 * Validate `shuffle <on|off>` mode and optional target device (D13).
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
 * Validate `repeat <off|track|context>` mode and optional target device (D13).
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
 * Validate `transfer <device_id> [--play[=true|false]]` arguments (D13, I7).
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
