import type { HttpError } from "./nouns.ts";

/**
 * Format an {@link HttpError} for harness output (`[<exitCode>/<code>] <message>`).
 *
 * @param error - Structured HTTP error.
 * @returns Formatted error string.
 */
export function formatHttpError(error: HttpError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}
