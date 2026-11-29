/**
 * Input identification heuristic — delegates to {@link parseEntityReference} in the shared kernel (D7, I3).
 *
 * @module
 */

import { argsError, ErrorCode } from "./errors.js";
import { type EntityReference, parseEntityReference } from "./shared/entity.ts";

/** Classified user input reference (canonical URI, bare 22-char ID, or search query). */
export type Identified = EntityReference;

/**
 * Classify a CLI entity input into a Spotify URI, 22-character base-62 ID, or search query.
 *
 * @param input - Raw CLI input string.
 * @returns Classified {@link Identified} reference.
 * @throws `SpotifyCliError` with `INVALID_ARGUMENT` (exit 1) on empty or malformed Spotify URIs/URLs.
 */
export function identify(input: string): Identified {
  const parsed = parseEntityReference(input);
  if (!parsed.ok) {
    throw argsError(parsed.error, ErrorCode.INVALID_ARGUMENT);
  }
  return parsed.value;
}
