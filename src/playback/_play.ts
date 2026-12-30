/**
 * Internal `play` and `queue add` target-validation and request-building verbs for `src/playback/`.
 *
 * @internal
 * @module
 */

import { parseEntityReference } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import { parseOptionalNonNegativeInt } from "./_transport.ts";
import type {
  PlaybackError,
  PlayInput,
  PlayRequest,
  PlayTargetType,
  QueueAddInput,
  QueueTargetType,
  ValidatedPlayInput,
  ValidatedQueueAddInput,
} from "./nouns.ts";

const PLAY_TARGET_TYPES: readonly PlayTargetType[] = ["track", "album", "artist", "playlist", "show", "episode"];
const CONTAINER_TYPES: readonly PlayTargetType[] = ["album", "playlist", "artist", "show"];

function isPlayTargetType(value: string): value is PlayTargetType {
  return PLAY_TARGET_TYPES.some((t) => t === value);
}

function isContainerType(value: PlayTargetType): boolean {
  return CONTAINER_TYPES.some((t) => t === value);
}

/**
 * Validate `play` arguments, flags, target reference, and context constraints (D7, D13, D25, I3, I7).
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

  const offsetResult = parseOptionalNonNegativeInt(input.offset, "--offset must be a non-negative integer");
  if (!offsetResult.ok) return offsetResult;
  const offset = offsetResult.value;

  const positionResult = parseOptionalNonNegativeInt(input.position, "--position must be a non-negative integer");
  if (!positionResult.ok) return positionResult;
  const positionMs = positionResult.value;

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
