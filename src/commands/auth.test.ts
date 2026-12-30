import { describe, expect, test } from "bun:test";
import { REQUIRED_SCOPES } from "../auth/nouns.ts";
import { parseArgs } from "../cli.js";
import { ErrorCode, ExitCode, SpotifyCliError } from "../errors.js";
import { createBrowserMock } from "../integrations/browser/mock.ts";
import { buildBrowserCommand } from "../integrations/browser/real.ts";
import { createCallbackServerMock } from "../integrations/callback-server/mock.ts";
import { createClockMock } from "../integrations/clock/mock.ts";
import { createLocalStoreMock } from "../integrations/local-store/mock.ts";
import { createSpotifyAccountsMock } from "../integrations/spotify-accounts/mock.ts";
import { createTerminalMock } from "../integrations/terminal/mock.ts";
import { createAuthCommands } from "./auth.js";
import type { ParsedArgs } from "./index.js";

function args(positional: string[] = [], flags: Record<string, string> = {}): ParsedArgs {
  return { positional, flags, multiFlags: {} };
}

function setupAuth() {
  const clock = createClockMock();
  const store = createLocalStoreMock();
  const browser = createBrowserMock();
  const callbackServer = createCallbackServerMock();
  const accounts = createSpotifyAccountsMock();
  const terminal = createTerminalMock();
  let captured: unknown;
  const notices: Array<{ event: string; details?: Record<string, unknown> }> = [];

  const handlers = createAuthCommands({
    readSession: store.readSession,
    writeSession: store.writeSession,
    deleteSession: store.deleteSession,
    readClientConfig: store.readClientConfig,
    writeClientConfig: store.writeClientConfig,
    readEnvClientId: store.readEnvClientId,
    generatePkce: accounts.generatePkce,
    openBrowser: browser.open,
    startCallbackServer: callbackServer.start,
    readCallbackUrl: terminal.readLine,
    exchangeAuthCode: accounts.exchangeAuthCode,
    now: clock.now,
    writeOutput: (data) => {
      captured = data;
    },
    writeNotice: (event, details) => {
      notices.push(details ? { event, details } : { event });
    },
  });

  return {
    clock,
    store,
    browser,
    callbackServer,
    accounts,
    terminal,
    handlers,
    getOutput: () => captured,
    notices,
  };
}

describe("auth login command", () => {
  test("completes local PKCE login, emits notice, saves config+tokens, and outputs string[] scope", async () => {
    const ctx = setupAuth();
    ctx.callbackServer.queueCallback("code_1", "MATCH");

    await ctx.handlers.loginCommand(args([], { "client-id": "my-client-id" }));

    expect(ctx.notices).toHaveLength(1);
    expect(ctx.notices[0]?.event).toBe("waiting_for_login");
    expect(ctx.getOutput()).toEqual({
      status: "logged_in",
      expires_at: ctx.clock.now().getTime() + 3_600_000,
      scope: [...REQUIRED_SCOPES],
    });
    expect(ctx.store.inspect()).toBe("tokens=present mode=0600 config=my-client-id mode=0600");
  });

  test("completes --no-browser login without opening browser or binding callback server", async () => {
    const ctx = setupAuth();
    ctx.callbackServer.failNextBindPortInUse();
    ctx.terminal.queueLine("http://127.0.0.1:8888/callback?code=headless_1&state=mock_state_1");

    await ctx.handlers.loginCommand(args([], { "client-id": "my-client-id", "no-browser": "" }));

    expect(ctx.browser.openedUrls()).toHaveLength(0);
    expect(ctx.callbackServer.bindCount()).toBe(0);
    expect(ctx.store.inspect()).toBe("tokens=present mode=0600 config=my-client-id mode=0600");
  });

  test("rejects empty --no-browser= with INVALID_ARGUMENT (exit 1) instead of enabling headless login (D13)", async () => {
    const ctx = setupAuth();
    ctx.terminal.queueLine("http://127.0.0.1:8888/callback?code=headless_1&state=mock_state_1");

    try {
      const parsed = parseArgs(["bun", "cli.ts", "auth", "login", "--no-browser=", "--client-id", "my-client-id"]);
      await ctx.handlers.loginCommand(parsed.args);
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(SpotifyCliError);
      if (!(e instanceof SpotifyCliError)) return;
      expect(e.exitCode).toBe(ExitCode.ARGS);
      expect(e.details.code).toBe(ErrorCode.INVALID_ARGUMENT);
    }
    expect(ctx.notices).toHaveLength(0);
    expect(ctx.store.inspect()).toBe("tokens=missing mode=none config=missing mode=none");
  });

  test("rejects empty --client-id with INVALID_ARGUMENT (exit 1)", async () => {
    const ctx = setupAuth();
    try {
      await ctx.handlers.loginCommand(args([], { "client-id": "" }));
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(SpotifyCliError);
      expect((e as SpotifyCliError).exitCode).toBe(ExitCode.ARGS);
      expect((e as SpotifyCliError).details.code).toBe(ErrorCode.INVALID_ARGUMENT);
    }
  });

  test("rejects port conflict with OAUTH_FAILED suggesting --no-browser and leaves config untouched (I6)", async () => {
    const ctx = setupAuth();
    ctx.callbackServer.failNextBindPortInUse();

    try {
      await ctx.handlers.loginCommand(args([], { "client-id": "my-client-id" }));
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(SpotifyCliError);
      expect((e as SpotifyCliError).exitCode).toBe(ExitCode.AUTH);
      expect((e as SpotifyCliError).details.code).toBe(ErrorCode.OAUTH_FAILED);
      expect((e as SpotifyCliError).message).toContain("--no-browser");
    }
    expect(ctx.store.inspect()).toBe("tokens=missing mode=none config=missing mode=none");
  });
});

describe("auth logout command", () => {
  test("deletes tokens idempotently while preserving Client Config", async () => {
    const ctx = setupAuth();
    ctx.callbackServer.queueCallback("code_1", "MATCH");
    await ctx.handlers.loginCommand(args([], { "client-id": "my-client-id" }));

    await ctx.handlers.logoutCommand(args());
    expect(ctx.getOutput()).toEqual({ status: "logged_out" });
    expect(ctx.store.inspect()).toBe("tokens=missing mode=none config=my-client-id mode=0600");

    // Idempotent second call
    await ctx.handlers.logoutCommand(args());
    expect(ctx.getOutput()).toEqual({ status: "logged_out" });
  });
});

describe("auth status command", () => {
  test("reports not_logged_in, valid, expired, and corrupted distinctly", async () => {
    const ctx = setupAuth();

    await ctx.handlers.authStatusCommand(args());
    expect(ctx.getOutput()).toEqual({ status: "not_logged_in" });

    ctx.callbackServer.queueCallback("code_1", "MATCH");
    await ctx.handlers.loginCommand(args([], { "client-id": "my-client-id" }));

    await ctx.handlers.authStatusCommand(args());
    expect(ctx.getOutput()).toEqual({
      status: "valid",
      expires_at: ctx.clock.now().getTime() + 3_600_000,
      scope: [...REQUIRED_SCOPES],
    });

    ctx.clock.advance({ ms: 59 * 60_000 });
    await ctx.handlers.authStatusCommand(args());
    expect(ctx.getOutput()).toEqual({
      status: "expired",
      expires_at: 1767607200000,
      scope: [...REQUIRED_SCOPES],
    });

    ctx.store.corruptTokens();
    await ctx.handlers.authStatusCommand(args());
    expect(ctx.getOutput()).toEqual({ status: "corrupted", error: "TOKEN_CORRUPTED" });
  });

  test("rejects unsupported flags and extra positional arguments on auth commands (D13)", async () => {
    const ctx = setupAuth();
    await expect(ctx.handlers.loginCommand(args(["extra"], { "client-id": "cid" }))).rejects.toThrow(
      /Unexpected argument: extra/,
    );
    await expect(ctx.handlers.loginCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(ctx.handlers.logoutCommand(args(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(ctx.handlers.logoutCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(ctx.handlers.authStatusCommand(args(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(ctx.handlers.authStatusCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
  });
});

describe("buildBrowserCommand", () => {
  test("uses OS-appropriate opener including Windows cmd /c start (D11)", () => {
    expect(buildBrowserCommand("https://example.com", "darwin")).toEqual(["open", "https://example.com"]);
    expect(buildBrowserCommand("https://example.com", "win32")).toEqual([
      "cmd",
      "/c",
      "start",
      "",
      "https://example.com",
    ]);
    expect(buildBrowserCommand("https://example.com", "linux")).toEqual(["xdg-open", "https://example.com"]);
  });
});
