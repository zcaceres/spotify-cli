import { err, ok, type Result } from "../shared/types.ts";
import {
  type HttpError,
  type HttpResponseOutcome,
  MAX_429_ATTEMPTS,
  RETRY_AFTER_CAP_MS,
  RETRY_AFTER_FLOOR_MS,
  type RetryPlan,
} from "./nouns.ts";

/**
 * Decide whether to retry or fail fast on an HTTP `429 Too Many Requests` response (D9, D16, I5).
 *
 * - Never sleeps after the final failed attempt (`attempt >= MAX_429_ATTEMPTS`).
 * - Fails immediately without sleeping if `Retry-After` exceeds 60 seconds.
 * - Floors `Retry-After: 0` to 1 second.
 * - Falls back to `1000 * attempt` ms when `Retry-After` is absent or non-numeric.
 *
 * @param attempt - 1-based attempt number (`1`, `2`, `3`).
 * @param retryAfterHeader - Raw `Retry-After` header value in seconds, if present.
 * @returns A {@link RetryPlan} specifying either a bounded wait or immediate failure.
 */
export function planRateLimitRetry(attempt: number, retryAfterHeader: string | undefined): RetryPlan {
  if (attempt >= MAX_429_ATTEMPTS) {
    return {
      kind: "fail",
      error: {
        exitCode: 3,
        code: "RATE_LIMITED",
        message: "Rate limited after max retries",
      },
    };
  }

  if (retryAfterHeader !== undefined && /^\d+$/.test(retryAfterHeader.trim())) {
    const seconds = Number(retryAfterHeader.trim());
    const rawMs = seconds * 1000;
    if (rawMs > RETRY_AFTER_CAP_MS) {
      return {
        kind: "fail",
        error: {
          exitCode: 3,
          code: "RATE_LIMITED",
          message: `Rate limited: Retry-After ${seconds}s exceeds 60s cap`,
        },
      };
    }
    return { kind: "retry", waitMs: Math.max(RETRY_AFTER_FLOOR_MS, rawMs) };
  }

  return { kind: "retry", waitMs: RETRY_AFTER_FLOOR_MS * attempt };
}

/**
 * Classify a non-401 HTTP response into either an {@link HttpResponseOutcome} or a typed {@link HttpError}
 * (D9, D13, D16).
 *
 * @param status - HTTP status code.
 * @param body - Parsed JSON body when available.
 * @param contentType - Response `Content-Type` header, if present.
 * @param path - Request path included in error diagnostics.
 * @returns Classified success outcome or typed {@link HttpError}.
 */
export function classifyResponse(
  status: number,
  body: unknown,
  contentType: string | undefined,
  path: string,
): Result<HttpResponseOutcome, HttpError> {
  if (status === 204) {
    return ok({ kind: "empty" });
  }

  if (status >= 200 && status < 300) {
    if (contentType === undefined || !contentType.includes("application/json")) {
      return ok({ kind: "empty" });
    }
    return ok({ kind: "json", body });
  }

  if (status === 403) {
    return err({ exitCode: 3, code: "FORBIDDEN", message: `Spotify API error 403: ${path}` });
  }

  if (status === 404) {
    return err({ exitCode: 3, code: "NOT_FOUND", message: `Spotify API error 404: ${path}` });
  }

  if (status === 429) {
    return err({ exitCode: 3, code: "RATE_LIMITED", message: "Rate limited after max retries" });
  }

  return err({ exitCode: 3, code: "API_ERROR", message: `Spotify API error ${status}: ${path}` });
}

/**
 * Format an {@link HttpError} for harness output (`[<exitCode>/<code>] <message>`).
 *
 * @param error - Structured HTTP error.
 * @returns Formatted error string.
 */
export function formatHttpError(error: HttpError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}
