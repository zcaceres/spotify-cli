import { describe, expect, it } from "bun:test";
import { formatAuthError, formatAuthStatus, formatLogin, formatLogout } from "./format.ts";
import {
  type AuthSession,
  ClientId,
  EXPIRY_BUFFER_MS,
  OAUTH_REDIRECT_URI,
  REQUIRED_SCOPES,
  SPOTIFY_AUTHORIZE_URL,
} from "./nouns.ts";
import { authStatus, needsProactiveRefresh } from "./queries.ts";
import {
  completeLogin,
  completeRefresh,
  logout,
  parseCallbackUrl,
  requireSession,
  resolveClientId,
  startLogin,
  validateCallback,
} from "./verbs.ts";

const t0 = new Date("2026-01-05T09:00:00.000Z");

describe("resolveClientId", () => {
  it("prefers --client-id flag over env and stored config", () => {
    const res = resolveClientId({
      flag: "flag_id",
      env: "env_id",
      config: { clientId: ClientId("cfg_id") },
    });
    expect(res).toEqual({ ok: true, value: ClientId("flag_id") });
  });

  it("falls back to SPOTIFY_CLIENT_ID over stored config", () => {
    const res = resolveClientId({
      env: "env_id",
      config: { clientId: ClientId("cfg_id") },
    });
    expect(res).toEqual({ ok: true, value: ClientId("env_id") });
  });

  it("falls back to stored config when flag and env are absent", () => {
    const res = resolveClientId({
      config: { clientId: ClientId("cfg_id") },
    });
    expect(res).toEqual({ ok: true, value: ClientId("cfg_id") });
  });

  it("refuses empty --client-id with INVALID_ARGUMENT (exit 1)", () => {
    const res = resolveClientId({ flag: "   " });
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--client-id requires a value" },
    });
  });

  it("refuses when no client ID source exists with MISSING_CLIENT_ID (exit 2)", () => {
    const res = resolveClientId({});
    expect(res).toEqual({
      ok: false,
      error: {
        exitCode: 2,
        code: "MISSING_CLIENT_ID",
        message:
          "No client ID found. Provide --client-id, set SPOTIFY_CLIENT_ID, or save to ~/.spotify-cli/config.json",
      },
    });
  });
});

describe("startLogin", () => {
  it("builds a PKCE S256 authorize URL requesting all 16 required scopes", () => {
    expect(REQUIRED_SCOPES).toHaveLength(16);
    expect(REQUIRED_SCOPES).toContain("user-read-playback-position");

    const plan = startLogin(ClientId("my_client_id"), { verifier: "verifier_1", challenge: "challenge_1" }, "state_1");

    expect(plan.clientId).toBe(ClientId("my_client_id"));
    expect(plan.state).toBe("state_1");
    expect(plan.codeVerifier).toBe("verifier_1");

    const url = new URL(plan.authorizeUrl);
    expect(`${url.origin}${url.pathname}`).toBe(SPOTIFY_AUTHORIZE_URL);
    expect(url.searchParams.get("client_id")).toBe("my_client_id");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("redirect_uri")).toBe(OAUTH_REDIRECT_URI);
    expect(url.searchParams.get("scope")).toBe(REQUIRED_SCOPES.join(" "));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe("challenge_1");
    expect(url.searchParams.get("state")).toBe("state_1");
  });
});

describe("parseCallbackUrl", () => {
  it("parses code and state from a full redirected callback URL", () => {
    const res = parseCallbackUrl("  http://127.0.0.1:8888/callback?code=abc123&state=state_1  ");
    expect(res).toEqual({ ok: true, value: { code: "abc123", state: "state_1" } });
  });

  it("extracts OAuth error from a redirected callback URL", () => {
    const res = parseCallbackUrl("http://127.0.0.1:8888/callback?error=access_denied&state=state_1");
    expect(res).toEqual({ ok: true, value: { error: "access_denied", state: "state_1" } });
  });

  it("refuses empty or whitespace-only stdin input with OAUTH_FAILED", () => {
    const res = parseCallbackUrl("   \n");
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "OAUTH_FAILED", message: "No callback URL provided on stdin" },
    });
  });

  it("refuses a bare authorization code or malformed URL with OAUTH_FAILED", () => {
    const res = parseCallbackUrl("AQBbareCodeOnly123");
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "OAUTH_FAILED", message: "Invalid callback URL: paste the full redirected URL" },
    });
  });

  it("refuses a URL whose origin or path does not match the redirect URI", () => {
    const res = parseCallbackUrl("https://example.com/callback?code=abc&state=state_1");
    expect(res).toEqual({
      ok: false,
      error: {
        exitCode: 2,
        code: "OAUTH_FAILED",
        message: "Invalid callback URL: expected redirect URI http://127.0.0.1:8888/callback",
      },
    });
  });
});

describe("validateCallback", () => {
  it("accepts a callback with code and matching CSRF state", () => {
    const res = validateCallback({ code: "abc", state: "state_1" }, "state_1");
    expect(res).toEqual({ ok: true, value: { code: "abc", state: "state_1" } });
  });

  it("refuses Spotify OAuth error with OAUTH_FAILED", () => {
    const res = validateCallback({ error: "access_denied" }, "state_1");
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "OAUTH_FAILED", message: "OAuth error: access_denied" },
    });
  });

  it("refuses missing code or state with OAUTH_FAILED", () => {
    const res = validateCallback({ code: "abc" }, "state_1");
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "OAUTH_FAILED", message: "Missing code or state in callback" },
    });
  });

  it("refuses mismatched CSRF state with OAUTH_FAILED", () => {
    const res = validateCallback({ code: "abc", state: "wrong" }, "state_1");
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "OAUTH_FAILED", message: "State mismatch — possible CSRF attack" },
    });
  });
});

describe("completeLogin", () => {
  it("parses token response into AuthSession with Unix ms expires_at and string[] scope", () => {
    const res = completeLogin(
      {
        access_token: "acc_1",
        refresh_token: "ref_1",
        expires_in: 3600,
        scope: "user-read-private user-read-email",
      },
      t0,
    );

    expect(res).toEqual({
      ok: true,
      value: {
        session: {
          accessToken: "acc_1",
          refreshToken: "ref_1",
          expiresAt: t0.getTime() + 3_600_000,
          scope: ["user-read-private", "user-read-email"],
        },
        result: {
          status: "logged_in",
          expires_at: t0.getTime() + 3_600_000,
          scope: ["user-read-private", "user-read-email"],
        },
      },
    });
  });

  it("refuses malformed Spotify token responses with OAUTH_FAILED", () => {
    const res = completeLogin({ access_token: "acc_1" }, t0);
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "OAUTH_FAILED", message: "Invalid token response from Spotify" },
    });
  });
});

describe("authStatus", () => {
  const session: AuthSession = {
    accessToken: "acc_1",
    refreshToken: "ref_1",
    expiresAt: t0.getTime() + 3_600_000,
    scope: ["user-read-private", "user-read-email"],
  };

  it("returns not_logged_in when tokens are missing", () => {
    expect(authStatus({ kind: "missing" }, t0)).toEqual({ status: "not_logged_in" });
  });

  it("returns corrupted with TOKEN_CORRUPTED when tokens are unreadable", () => {
    expect(authStatus({ kind: "corrupted", reason: "invalid JSON" }, t0)).toEqual({
      status: "corrupted",
      error: "TOKEN_CORRUPTED",
    });
  });

  it("returns valid 1ms before the 60s expiry buffer", () => {
    const beforeBuffer = new Date(session.expiresAt - EXPIRY_BUFFER_MS - 1);
    expect(authStatus({ kind: "present", session }, beforeBuffer)).toEqual({
      status: "valid",
      expires_at: session.expiresAt,
      scope: session.scope,
    });
  });

  it("returns expired exactly at the 60s expiry buffer", () => {
    const atBuffer = new Date(session.expiresAt - EXPIRY_BUFFER_MS);
    expect(authStatus({ kind: "present", session }, atBuffer)).toEqual({
      status: "expired",
      expires_at: session.expiresAt,
      scope: session.scope,
    });
  });
});

describe("requireSession", () => {
  const session: AuthSession = {
    accessToken: "acc_1",
    refreshToken: "ref_1",
    expiresAt: t0.getTime() + 3_600_000,
    scope: ["user-read-private"],
  };

  it("returns the session when present", () => {
    expect(requireSession({ kind: "present", session })).toEqual({ ok: true, value: session });
  });

  it("refuses missing session with NOT_LOGGED_IN (exit 2)", () => {
    expect(requireSession({ kind: "missing" })).toEqual({
      ok: false,
      error: { exitCode: 2, code: "NOT_LOGGED_IN", message: "Not logged in. Run `spotify auth login` first." },
    });
  });

  it("refuses corrupted session with TOKEN_CORRUPTED (exit 2)", () => {
    expect(requireSession({ kind: "corrupted", reason: "invalid JSON" })).toEqual({
      ok: false,
      error: {
        exitCode: 2,
        code: "TOKEN_CORRUPTED",
        message: "Corrupted tokens file. Run `spotify auth login` to re-authenticate.",
      },
    });
  });
});

describe("needsProactiveRefresh", () => {
  const session: AuthSession = {
    accessToken: "acc_1",
    refreshToken: "ref_1",
    expiresAt: t0.getTime() + 3_600_000,
    scope: ["user-read-private"],
  };

  it("returns false 1ms before the 60s expiry buffer", () => {
    expect(needsProactiveRefresh(session, new Date(session.expiresAt - EXPIRY_BUFFER_MS - 1))).toBe(false);
  });

  it("returns true at and past the 60s expiry buffer", () => {
    expect(needsProactiveRefresh(session, new Date(session.expiresAt - EXPIRY_BUFFER_MS))).toBe(true);
    expect(needsProactiveRefresh(session, new Date(session.expiresAt + 1_000))).toBe(true);
  });
});

describe("completeRefresh", () => {
  const prior: AuthSession = {
    accessToken: "acc_1",
    refreshToken: "ref_1",
    expiresAt: t0.getTime() + 3_600_000,
    scope: ["user-read-private", "user-read-email"],
  };

  it("updates accessToken, refreshToken, expiresAt, and scope when all are returned", () => {
    const res = completeRefresh(
      { access_token: "acc_2", refresh_token: "ref_2", expires_in: 3600, scope: "user-read-private" },
      prior,
      t0,
    );
    expect(res).toEqual({
      ok: true,
      value: {
        accessToken: "acc_2",
        refreshToken: "ref_2",
        expiresAt: t0.getTime() + 3_600_000,
        scope: ["user-read-private"],
      },
    });
  });

  it("preserves prior refreshToken and scope when Spotify omits them (D11, I6)", () => {
    const res = completeRefresh({ access_token: "acc_2", expires_in: 3600 }, prior, t0);
    expect(res).toEqual({
      ok: true,
      value: {
        accessToken: "acc_2",
        refreshToken: "ref_1",
        expiresAt: t0.getTime() + 3_600_000,
        scope: ["user-read-private", "user-read-email"],
      },
    });
  });

  it("preserves prior scope when Spotify returns an empty scope string", () => {
    const res = completeRefresh({ access_token: "acc_2", expires_in: 3600, scope: "   " }, prior, t0);
    expect(res).toEqual({
      ok: true,
      value: {
        accessToken: "acc_2",
        refreshToken: "ref_1",
        expiresAt: t0.getTime() + 3_600_000,
        scope: ["user-read-private", "user-read-email"],
      },
    });
  });

  it("refuses malformed refresh responses with TOKEN_EXPIRED", () => {
    const res = completeRefresh({ expires_in: 3600 }, prior, t0);
    expect(res).toEqual({
      ok: false,
      error: { exitCode: 2, code: "TOKEN_EXPIRED", message: "Invalid token refresh response from Spotify" },
    });
  });
});

describe("logout", () => {
  it("returns logged_out", () => {
    expect(logout()).toEqual({ status: "logged_out" });
  });
});

describe("format parity (JSON and --text)", () => {
  it("formats login with expires_at and scopes in both modes", () => {
    const data = { status: "logged_in" as const, expires_at: 1767607200000, scope: ["a", "b"] };
    expect(formatLogin(data, "json")).toEqual([JSON.stringify(data)]);
    expect(formatLogin(data, "text")).toEqual(["Logged in", "Expires at: 1767607200000", "Scopes: a, b"]);
  });

  it("formats all four auth status states in both modes", () => {
    expect(formatAuthStatus({ status: "not_logged_in" }, "text")).toEqual(["Auth status: not_logged_in"]);
    expect(formatAuthStatus({ status: "corrupted", error: "TOKEN_CORRUPTED" }, "text")).toEqual([
      "Auth status: corrupted (TOKEN_CORRUPTED)",
    ]);
    expect(formatAuthStatus({ status: "valid", expires_at: 1767607200000, scope: ["a", "b"] }, "text")).toEqual([
      "Auth status: valid",
      "Expires at: 1767607200000",
      "Scopes: a, b",
    ]);
    expect(formatAuthStatus({ status: "expired", expires_at: 1767607200000, scope: ["a"] }, "text")).toEqual([
      "Auth status: expired",
      "Expires at: 1767607200000",
      "Scopes: a",
    ]);
  });

  it("formats logout and errors consistently", () => {
    expect(formatLogout({ status: "logged_out" }, "json")).toEqual(['{"status":"logged_out"}']);
    expect(formatLogout({ status: "logged_out" }, "text")).toEqual(["Logged out"]);
    expect(formatAuthError({ exitCode: 2, code: "OAUTH_FAILED", message: "boom" })).toBe("[2/OAUTH_FAILED] boom");
  });
});
