import type { OutputMode } from "../shared/types.ts";
import type { AuthError, AuthStatus, LoginResult, LogoutResult } from "./nouns.ts";

/**
 * Format a {@link LoginResult} in JSON or `--text` mode with full field parity (D1, D12, I1, I9).
 *
 * @param result - Structured login result.
 * @param format - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatLogin(result: LoginResult, format: OutputMode): readonly string[] {
  switch (format) {
    case "json":
      return [JSON.stringify(result)];
    case "text":
      return ["Logged in", `Expires at: ${result.expires_at}`, `Scopes: ${result.scope.join(", ")}`];
    default:
      return format satisfies never;
  }
}

/**
 * Format an {@link AuthStatus} in JSON or `--text` mode with full field parity (D1, D11, D12, D17, I1, I9).
 *
 * @param result - Derived auth status result.
 * @param format - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatAuthStatus(result: AuthStatus, format: OutputMode): readonly string[] {
  if (format === "json") {
    return [JSON.stringify(result)];
  }

  switch (result.status) {
    case "not_logged_in":
      return ["Auth status: not_logged_in"];
    case "corrupted":
      return [`Auth status: corrupted (${result.error})`];
    case "valid":
    case "expired":
      return [
        `Auth status: ${result.status}`,
        `Expires at: ${result.expires_at}`,
        `Scopes: ${result.scope.join(", ")}`,
      ];
    default:
      return result satisfies never;
  }
}

/**
 * Format a {@link LogoutResult} in JSON or `--text` mode (D1, D17, I1).
 *
 * @param result - Logout result.
 * @param format - Target output mode.
 * @returns Non-empty output lines.
 */
export function formatLogout(result: LogoutResult, format: OutputMode): readonly string[] {
  switch (format) {
    case "json":
      return [JSON.stringify(result)];
    case "text":
      return ["Logged out"];
    default:
      return format satisfies never;
  }
}

/**
 * Format a structured {@link AuthError} for harness output (`[<exitCode>/<code] <message>`).
 *
 * @param error - Structured auth error.
 * @returns Formatted error string.
 */
export function formatAuthError(error: AuthError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}
