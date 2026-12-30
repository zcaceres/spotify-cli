/**
 * Auth and Metadata Cache `--text` CLI formatters delegating to `src/auth/format.ts` and `src/cache/format.ts`
 * (CA-3, CA-4, D1, D8, D11, D14, I1).
 *
 * @module
 */

import { z } from "zod";
import {
  formatAuthStatus as formatAuthStatusLines,
  formatLogin as formatLoginLines,
  formatLogout as formatLogoutLines,
} from "../auth/format.ts";
import type { AuthStatus, LoginResult, LogoutResult } from "../auth/nouns.ts";
import { formatCacheClearLines, formatCacheStatusLines } from "../cache/format.ts";
import { type Rec, str } from "./shared.ts";

/**
 * Formats an `auth login` result for `--text` output (D1, D14).
 *
 * @param data - Normalized {@link LoginResult} payload from `auth login`.
 * @returns Human-readable login confirmation text.
 */
export function formatLogin(data: unknown): string {
  if (typeof data === "object" && data !== null && (data as Rec).status === "logged_in") {
    const d = data as Rec;
    const scope = Array.isArray(d.scope)
      ? d.scope.map((s) => String(s))
      : typeof d.scope === "string"
        ? d.scope.split(/\s+/).filter((s) => s.length > 0)
        : [];
    const result: LoginResult = {
      status: "logged_in",
      expires_at: typeof d.expires_at === "number" ? d.expires_at : 0,
      scope,
    };
    return formatLoginLines(result, "text").join("\n");
  }
  return str(data);
}

/**
 * Formats an `auth logout` result for `--text` output (D1, D14).
 *
 * @returns Human-readable logout confirmation text.
 */
export function formatLogout(): string {
  const result: LogoutResult = { status: "logged_out" };
  return formatLogoutLines(result, "text").join("\n");
}

/**
 * Formats an `auth status` result for `--text` output (D1, D14).
 *
 * @param data - Normalized {@link AuthStatus} payload from `auth status`.
 * @returns Human-readable authentication status text.
 */
export function formatAuthStatus(data: unknown): string {
  if (typeof data !== "object" || data === null) {
    return formatAuthStatusLines({ status: "not_logged_in" }, "text").join("\n");
  }
  const d = data as Rec;
  let status: AuthStatus;
  if (d.status === "corrupted") {
    status = { status: "corrupted", error: "TOKEN_CORRUPTED" };
  } else if (d.status === "valid" || d.status === "expired") {
    const scope = Array.isArray(d.scope) ? d.scope.map((s) => String(s)) : [];
    status = {
      status: d.status,
      expires_at: typeof d.expires_at === "number" ? d.expires_at : 0,
      scope,
    };
  } else {
    status = { status: "not_logged_in" };
  }
  return formatAuthStatusLines(status, "text").join("\n");
}

const NormalizedCacheStatusSchema = z.object({
  status: z.enum(["ready", "empty", "corrupted"]),
  entries: z.number(),
  expired_entries: z.number(),
  max_entries: z.number(),
  ttl_days: z.number(),
  path: z.string(),
});

const NormalizedCacheClearSchema = z.object({
  status: z.literal("cleared"),
  cleared_entries: z.number(),
});

/** Formats `spotify cache status` via `src/cache/format.ts` with JSON/`--text` parity (CA-3, D1, D8, I1). */
export function formatCacheStatus(data: unknown): string {
  const parsed = NormalizedCacheStatusSchema.safeParse(data);
  if (parsed.success) {
    return formatCacheStatusLines(parsed.data, "text").join("\n");
  }
  return str(data);
}

/** Formats `spotify cache clear` via `src/cache/format.ts` with JSON/`--text` parity (CA-4, D1, D8, I1). */
export function formatCacheClear(data: unknown): string {
  const parsed = NormalizedCacheClearSchema.safeParse(data);
  if (parsed.success) {
    return formatCacheClearLines(parsed.data, "text").join("\n");
  }
  return str(data);
}
