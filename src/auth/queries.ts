import { type AuthStatusResult, EXPIRY_BUFFER_MS, type StoredSessionRead } from "./nouns.ts";

/**
 * Derive {@link AuthStatusResult} from the stored session state and current clock time (D11, D12, D17, I6, I9).
 *
 * @param read - Result of reading `tokens.json` from local storage.
 * @param now - Current timestamp from the Clock port.
 * @returns Derived {@link AuthStatusResult}.
 */
export function authStatus(read: StoredSessionRead, now: Date): AuthStatusResult {
  switch (read.kind) {
    case "missing":
      return { status: "not_logged_in" };
    case "corrupted":
      return { status: "corrupted", error: "TOKEN_CORRUPTED" };
    case "present": {
      const expired = now.getTime() >= read.session.expiresAt - EXPIRY_BUFFER_MS;
      return {
        status: expired ? "expired" : "valid",
        expires_at: read.session.expiresAt,
        scope: read.session.scope,
      };
    }
    default:
      return read satisfies never;
  }
}
