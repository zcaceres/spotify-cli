/** Per-request HTTP timeout in milliseconds (D9, I5). */
export const HTTP_TIMEOUT_MS = 15_000;

/** Total attempts permitted for HTTP 429 rate-limited requests (1 initial + 2 retries, D16). */
export const MAX_429_ATTEMPTS = 3;

/** Minimum wait duration in milliseconds on HTTP 429 (prevents spinning on `Retry-After: 0`, D16). */
export const RETRY_AFTER_FLOOR_MS = 1_000;

/** Maximum wait duration in milliseconds on HTTP 429 before failing fast (D16). */
export const RETRY_AFTER_CAP_MS = 60_000;

/** Machine-readable error codes emitted by the HTTP resilience context. */
export type HttpErrorCode = "API_ERROR" | "RATE_LIMITED" | "NOT_FOUND" | "FORBIDDEN" | "NETWORK_ERROR";

/** Exit codes emitted by the HTTP resilience context (`3` API, `4` network). */
export type HttpExitCode = 3 | 4;

/** Structured domain error returned by HTTP resilience verbs and ports. */
export type HttpError = {
  /** CLI exit code (`3` or `4`). */
  readonly exitCode: HttpExitCode;
  /** Machine-readable error code. */
  readonly code: HttpErrorCode;
  /** Human-readable error explanation. */
  readonly message: string;
};

/** Outcome of evaluating how to handle an HTTP 429 response (D9, D16, I5). */
export type RetryPlan =
  | { readonly kind: "retry"; readonly waitMs: number }
  | { readonly kind: "fail"; readonly error: HttpError };

/** Classified success outcome for a non-error HTTP response. */
export type HttpResponseOutcome = { readonly kind: "empty" } | { readonly kind: "json"; readonly body: unknown };

/** Raw HTTP response delivered by the Spotify Web API port. */
export type RawHttpResponse = {
  /** HTTP status code. */
  readonly status: number;
  /** Parsed JSON body when present. */
  readonly body?: unknown;
  /** Value of the `Content-Type` response header, if present. */
  readonly contentType?: string;
  /** Value of the `Retry-After` response header, if present. */
  readonly retryAfter?: string;
};
