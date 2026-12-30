import { ErrorCode, ExitCode, SpotifyCliError } from "../../errors.js";
import { err, ok, type Result } from "../../shared/types.ts";

/** Non-auth Spotify Web API error mapped from {@link SpotifyCliError} or unknown failures. */
export type MappedSpotifyApiError =
  | { readonly exitCode: 3; readonly code: "NOT_FOUND"; readonly message: string }
  | { readonly exitCode: 3; readonly code: "FORBIDDEN"; readonly message: string }
  | { readonly exitCode: 3; readonly code: "RATE_LIMITED"; readonly message: string }
  | { readonly exitCode: 3; readonly code: "API_ERROR"; readonly message: string }
  | { readonly exitCode: 4; readonly code: "NETWORK_ERROR"; readonly message: string };

/** {@link MappedSpotifyApiError} extended with `DEPRECATED` for Nov 2024 restricted endpoints (D3). */
export type MappedDeprecatedApiError =
  | MappedSpotifyApiError
  | { readonly exitCode: 3; readonly code: "DEPRECATED"; readonly message: string };

/**
 * Map a thrown error from `spotifyFetch` into a typed {@link MappedSpotifyApiError}, re-throwing `ExitCode.AUTH`
 * unchanged so authentication failures propagate to the CLI error boundary (D5, D13).
 *
 * @param error - Unknown error thrown by a Spotify Web API call.
 * @returns Typed non-auth API or network error.
 * @throws {SpotifyCliError} Re-throws when `error.exitCode === ExitCode.AUTH`.
 */
export function mapSpotifyApiError(error: unknown): MappedSpotifyApiError {
  if (error instanceof SpotifyCliError) {
    if (error.exitCode === ExitCode.AUTH) {
      throw error;
    }
    if (error.exitCode === ExitCode.NETWORK) {
      return { exitCode: 4, code: "NETWORK_ERROR", message: error.message };
    }
    if (error.details.code === ErrorCode.NOT_FOUND) {
      return { exitCode: 3, code: "NOT_FOUND", message: error.message };
    }
    if (error.details.code === ErrorCode.FORBIDDEN) {
      return { exitCode: 3, code: "FORBIDDEN", message: error.message };
    }
    if (error.details.code === ErrorCode.RATE_LIMITED) {
      return { exitCode: 3, code: "RATE_LIMITED", message: error.message };
    }
    return { exitCode: 3, code: "API_ERROR", message: error.message };
  }
  return { exitCode: 3, code: "API_ERROR", message: error instanceof Error ? error.message : String(error) };
}

/**
 * Map a thrown error from a deprecated Spotify Web API endpoint, converting `403`/`404` into `DEPRECATED` (D3).
 *
 * @param error - Unknown error thrown by a Spotify Web API call.
 * @param deprecatedMessage - Message surfaced when Spotify rejects the deprecated endpoint with `403`/`404`.
 * @returns Typed API, deprecated, or network error.
 * @throws {SpotifyCliError} Re-throws when `error.exitCode === ExitCode.AUTH`.
 */
export function mapDeprecatedSpotifyApiError(error: unknown, deprecatedMessage: string): MappedDeprecatedApiError {
  if (error instanceof SpotifyCliError) {
    if (error.exitCode === ExitCode.AUTH) {
      throw error;
    }
    if (error.exitCode === ExitCode.NETWORK) {
      return { exitCode: 4, code: "NETWORK_ERROR", message: error.message };
    }
    const status = error.details.status;
    if (
      status === 403 ||
      status === 404 ||
      error.details.code === ErrorCode.FORBIDDEN ||
      error.details.code === ErrorCode.NOT_FOUND
    ) {
      return { exitCode: 3, code: "DEPRECATED", message: deprecatedMessage };
    }
  }
  return mapSpotifyApiError(error);
}

/**
 * Execute a Spotify Web API call and wrap its outcome in a {@link Result} using {@link mapSpotifyApiError}.
 *
 * @param fn - Async operation performing one or more `spotifyFetch` calls.
 * @returns `ok(value)` on success or `err(MappedSpotifyApiError)` on failure.
 */
export async function runApiPort<T>(fn: () => Promise<T>): Promise<Result<T, MappedSpotifyApiError>> {
  try {
    return ok(await fn());
  } catch (error) {
    return err(mapSpotifyApiError(error));
  }
}

/**
 * Execute a Spotify Web API call that already returns a {@link Result}, mapping thrown errors via
 * {@link mapSpotifyApiError}.
 *
 * @param fn - Async operation returning a {@link Result}.
 * @returns Returned {@link Result} or `err(MappedSpotifyApiError)` if `fn` throws.
 */
export async function runApiPortResult<T, E>(
  fn: () => Promise<Result<T, E>>,
): Promise<Result<T, E | MappedSpotifyApiError>> {
  try {
    return await fn();
  } catch (error) {
    return err(mapSpotifyApiError(error));
  }
}

/**
 * Execute a deprecated Spotify Web API call, mapping `403`/`404` failures to `DEPRECATED` (D3).
 *
 * @param deprecatedMessage - Message surfaced when Spotify returns `403`/`404`.
 * @param fn - Async operation performing the deprecated endpoint fetch.
 * @returns `ok(value)` on success or `err(MappedDeprecatedApiError)` on failure.
 */
export async function runDeprecatedApiPort<T>(
  deprecatedMessage: string,
  fn: () => Promise<T>,
): Promise<Result<T, MappedDeprecatedApiError>> {
  try {
    return ok(await fn());
  } catch (error) {
    return err(mapDeprecatedSpotifyApiError(error, deprecatedMessage));
  }
}
