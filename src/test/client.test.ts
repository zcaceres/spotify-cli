import { describe, expect, mock, test } from "bun:test";
import { createSpotifyFetch } from "../api/client.js";
import { ClientId } from "../auth/nouns.ts";
import { apiError, argsError, authError, ErrorCode, ExitCode, networkError, SpotifyCliError } from "../errors.js";
import { createClockMock } from "../integrations/clock/mock.ts";
import { createLocalStoreMock } from "../integrations/local-store/mock.ts";
import { createSpotifyAccountsMock } from "../integrations/spotify-accounts/mock.ts";

async function setupClient(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, timeoutMs?: number) {
  const clock = createClockMock();
  const store = createLocalStoreMock();
  const accounts = createSpotifyAccountsMock();
  const sleeps: number[] = [];
  const notices: Array<{ event: string; details?: Record<string, unknown> }> = [];

  await store.writeClientConfig({ clientId: ClientId("fake-client-id") });
  await store.writeSession({
    accessToken: "fake-access-token",
    refreshToken: "fake-refresh-token",
    expiresAt: clock.now().getTime() + 3_600_000,
    scope: ["user-read-private"],
  });

  const spotifyFetch = createSpotifyFetch({
    readSession: store.readSession,
    writeSession: store.writeSession,
    readClientConfig: store.readClientConfig,
    readEnvClientId: store.readEnvClientId,
    refreshAccessToken: accounts.refreshAccessToken,
    now: clock.now,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.advance({ ms });
    },
    writeNotice: (event, details) => {
      notices.push(details ? { event, details } : { event });
    },
    fetchFn: fetchImpl as unknown as typeof fetch,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });

  return { clock, store, accounts, sleeps, notices, spotifyFetch };
}

describe("spotifyFetch", () => {
  test("builds URL from path and appends query params, skipping undefined", async () => {
    let capturedUrl = "";
    const { spotifyFetch } = await setupClient(async (url) => {
      capturedUrl = url;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    await spotifyFetch("/me/tracks", { params: { limit: 5, offset: undefined } });
    const parsed = new URL(capturedUrl);
    expect(parsed.pathname).toBe("/v1/me/tracks");
    expect(parsed.searchParams.get("limit")).toBe("5");
    expect(parsed.searchParams.has("offset")).toBe(false);
  });

  test("sends Authorization header, JSON body, and AbortSignal timeout", async () => {
    let capturedInit: RequestInit | undefined;
    const { spotifyFetch } = await setupClient(async (_url, init) => {
      capturedInit = init;
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    await spotifyFetch("/playlists/abc/items", {
      method: "POST",
      body: { uris: ["spotify:track:123"] },
    });

    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer fake-access-token");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(capturedInit?.method).toBe("POST");
    expect(capturedInit?.body).toBe(JSON.stringify({ uris: ["spotify:track:123"] }));
    expect(capturedInit?.signal).toBeDefined();
  });

  test("returns undefined for 204 and non-JSON success responses", async () => {
    const ctx204 = await setupClient(async () => new Response(null, { status: 204 }));
    expect(await ctx204.spotifyFetch("/me/player/pause")).toBeUndefined();

    const ctxText = await setupClient(
      async () => new Response("ok", { status: 200, headers: { "Content-Type": "text/plain" } }),
    );
    expect(await ctxText.spotifyFetch("/me/player/seek")).toBeUndefined();
  });

  test("proactively refreshes within 60s of expiry and writes session atomically once (D11, D15)", async () => {
    let authHeader = "";
    const ctx = await setupClient(async (_url, init) => {
      authHeader = (init?.headers as Record<string, string>).Authorization ?? "";
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    ctx.clock.advance({ ms: 59 * 60_000 });
    ctx.accounts.omitNextRefreshField("refresh_token");
    ctx.accounts.omitNextRefreshField("scope");

    expect(await ctx.spotifyFetch<{ ok: boolean }>("/me")).toEqual({ ok: true });
    expect(authHeader).toBe("Bearer mock_access_1");
    expect(ctx.store.writeCount()).toBe(2); // 1 setup + 1 refresh (no double write)
    const after = await ctx.store.readSession();
    expect(after.kind).toBe("present");
    if (after.kind === "present") {
      expect(after.session.refreshToken).toBe("fake-refresh-token");
      expect(after.session.scope).toEqual(["user-read-private"]);
    }
  });

  test("reactively refreshes and retries once on HTTP 401 (D11)", async () => {
    let calls = 0;
    const seenTokens: string[] = [];
    const ctx = await setupClient(async (_url, init) => {
      calls++;
      seenTokens.push((init?.headers as Record<string, string>).Authorization ?? "");
      if (calls === 1) {
        return new Response('{"error":"expired"}', { status: 401, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ retried: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    expect(await ctx.spotifyFetch<{ retried: boolean }>("/me")).toEqual({ retried: true });
    expect(seenTokens).toEqual(["Bearer fake-access-token", "Bearer mock_access_1"]);
    expect(ctx.store.writeCount()).toBe(2);
  });

  test("throws TOKEN_EXPIRED when reactive 401 retry also returns 401", async () => {
    const ctx = await setupClient(
      async () => new Response('{"error":"expired"}', { status: 401, headers: { "Content-Type": "application/json" } }),
    );

    try {
      await ctx.spotifyFetch("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(SpotifyCliError);
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.AUTH);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.TOKEN_EXPIRED);
    }
  });

  test("retries 429 with 1s floor on Retry-After 0, emits notice, and succeeds", async () => {
    let attempt = 0;
    const ctx = await setupClient(async () => {
      attempt++;
      if (attempt === 1) {
        return new Response("rate limited", { status: 429, headers: { "Retry-After": "0" } });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    expect(await ctx.spotifyFetch<{ ok: boolean }>("/me")).toEqual({ ok: true });
    expect(attempt).toBe(2);
    expect(ctx.sleeps).toEqual([1_000]);
    expect(ctx.notices).toEqual([{ event: "rate_limited", details: { retry_after_ms: 1_000 } }]);
  });

  test("fails fast without sleeping when Retry-After exceeds 60s (D9, I5)", async () => {
    const ctx = await setupClient(
      async () => new Response("rate limited", { status: 429, headers: { "Retry-After": "120" } }),
    );

    try {
      await ctx.spotifyFetch("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.RATE_LIMITED);
      expect((err as SpotifyCliError).message).toContain("60s cap");
    }
    expect(ctx.sleeps).toEqual([]);
  });

  test("sleeps only twice across 3 failed 429 attempts (never after final attempt, I5)", async () => {
    const ctx = await setupClient(
      async () => new Response("rate limited", { status: 429, headers: { "Retry-After": "2" } }),
    );

    try {
      await ctx.spotifyFetch("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.RATE_LIMITED);
      expect((err as SpotifyCliError).message).toContain("max retries");
    }
    expect(ctx.sleeps).toEqual([2_000, 2_000]);
  });

  test("maps 403, 404, 500, and network errors accurately without retrying", async () => {
    const makeStatus = async (status: number) => {
      const fn = mock(async () => new Response(`err ${status}`, { status }));
      const ctx = await setupClient(fn);
      try {
        await ctx.spotifyFetch("/test");
        expect.unreachable("should have thrown");
      } catch (err) {
        expect(fn).toHaveBeenCalledTimes(1);
        return err as SpotifyCliError;
      }
    };

    const e403 = await makeStatus(403);
    expect(e403.details.code).toBe(ErrorCode.FORBIDDEN);
    expect(e403.exitCode).toBe(ExitCode.API);

    const e404 = await makeStatus(404);
    expect(e404.details.code).toBe(ErrorCode.NOT_FOUND);
    expect(e404.exitCode).toBe(ExitCode.API);

    // D29: dedicated NO_ACTIVE_DEVICE (404) and PREMIUM_REQUIRED (403) error codes
    const noDevCtx = await setupClient(
      mock(
        async () =>
          new Response(
            JSON.stringify({ error: { status: 404, message: "No active device found", reason: "NO_ACTIVE_DEVICE" } }),
            {
              status: 404,
              headers: { "content-type": "application/json" },
            },
          ),
      ),
    );
    try {
      await noDevCtx.spotifyFetch("/me/player/pause", { method: "PUT" });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.API);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.NO_ACTIVE_DEVICE);
      expect((err as SpotifyCliError).message).toBe("No active device found");
    }

    const premCtx = await setupClient(
      mock(
        async () =>
          new Response(
            JSON.stringify({ error: { status: 403, message: "Premium required", reason: "PREMIUM_REQUIRED" } }),
            {
              status: 403,
              headers: { "content-type": "application/json" },
            },
          ),
      ),
    );
    try {
      await premCtx.spotifyFetch("/me/player/volume", { method: "PUT" });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.API);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.PREMIUM_REQUIRED);
      expect((err as SpotifyCliError).message).toBe("Premium required");
    }

    const e500 = await makeStatus(500);
    expect(e500.details.code).toBe(ErrorCode.API_ERROR);
    expect(e500.exitCode).toBe(ExitCode.API);

    const netFn = mock(async () => {
      throw new Error("DNS resolution failed");
    });
    const netCtx = await setupClient(netFn);
    try {
      await netCtx.spotifyFetch("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(netFn).toHaveBeenCalledTimes(1);
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.NETWORK);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.NETWORK_ERROR);
    }
  });

  test("throws NOT_LOGGED_IN when session is missing and TOKEN_CORRUPTED when session is corrupted (AU-6)", async () => {
    const missingStore = createLocalStoreMock();
    const clock = createClockMock();
    const accounts = createSpotifyAccountsMock();
    const noopSleep = async () => {};
    const noopNotice = () => {};
    const fetchMissing = createSpotifyFetch({
      readSession: missingStore.readSession,
      writeSession: missingStore.writeSession,
      readClientConfig: missingStore.readClientConfig,
      readEnvClientId: missingStore.readEnvClientId,
      refreshAccessToken: accounts.refreshAccessToken,
      now: clock.now,
      sleep: noopSleep,
      writeNotice: noopNotice,
      fetchFn: (async () => new Response("{}")) as unknown as typeof fetch,
    });

    try {
      await fetchMissing("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(SpotifyCliError);
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.AUTH);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.NOT_LOGGED_IN);
    }

    const corruptedStore = createLocalStoreMock();
    corruptedStore.corruptTokens();
    const fetchCorrupted = createSpotifyFetch({
      readSession: corruptedStore.readSession,
      writeSession: corruptedStore.writeSession,
      readClientConfig: corruptedStore.readClientConfig,
      readEnvClientId: corruptedStore.readEnvClientId,
      refreshAccessToken: accounts.refreshAccessToken,
      now: clock.now,
      sleep: noopSleep,
      writeNotice: noopNotice,
      fetchFn: (async () => new Response("{}")) as unknown as typeof fetch,
    });

    try {
      await fetchCorrupted("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(SpotifyCliError);
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.AUTH);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.TOKEN_CORRUPTED);
    }
  });

  test("maps mid-body read failure to NETWORK_ERROR and invalid 2xx JSON to API_ERROR (AU-9, AU-10)", async () => {
    const bodyDropResp = new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    bodyDropResp.json = async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    };
    const dropCtx = await setupClient(async () => bodyDropResp, 123);
    try {
      await dropCtx.spotifyFetch("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(SpotifyCliError);
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.NETWORK);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.NETWORK_ERROR);
      expect((err as SpotifyCliError).message).toBe("Request timed out after 123ms: /me");
    }

    const badJsonCtx = await setupClient(
      async () => new Response("{not valid json", { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    try {
      await badJsonCtx.spotifyFetch("/me");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(SpotifyCliError);
      expect((err as SpotifyCliError).exitCode).toBe(ExitCode.API);
      expect((err as SpotifyCliError).details.code).toBe(ErrorCode.API_ERROR);
    }
  });
});

describe("errors module", () => {
  test("SpotifyCliError has structured details and OAUTH_FAILED code", () => {
    const args = argsError("bad arg");
    expect(args.details.code).toBe(ErrorCode.MISSING_ARGUMENT);
    expect(args.exitCode).toBe(ExitCode.ARGS);

    const api = apiError("api failed", { status: 500, path: "/me" });
    expect(api.details.code).toBe(ErrorCode.API_ERROR);
    expect(api.details.status).toBe(500);
    expect(api.details.path).toBe("/me");

    const auth = authError("oauth failed", ErrorCode.OAUTH_FAILED);
    expect(auth.details.code).toBe(ErrorCode.OAUTH_FAILED);
    expect(auth.exitCode).toBe(ExitCode.AUTH);

    const net = networkError("timeout");
    expect(net.details.code).toBe(ErrorCode.NETWORK_ERROR);
  });

  test("error codes are exhaustive uppercase strings", () => {
    const codes = Object.values(ErrorCode) as string[];
    expect(codes).toContain("OAUTH_FAILED");
    for (const code of codes) {
      expect(typeof code).toBe("string");
      expect(code).toBe(code.toUpperCase());
    }
  });
});
