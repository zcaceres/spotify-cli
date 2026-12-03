import { describe, expect, it } from "bun:test";
import { HTTP_TIMEOUT_MS, MAX_429_ATTEMPTS, RETRY_AFTER_CAP_MS, RETRY_AFTER_FLOOR_MS } from "./nouns.ts";
import { classifyResponse, planRateLimitRetry } from "./verbs.ts";

describe("http constants", () => {
  it("matches decided resilience bounds (D9, D16, I5)", () => {
    expect(HTTP_TIMEOUT_MS).toBe(15_000);
    expect(MAX_429_ATTEMPTS).toBe(3);
    expect(RETRY_AFTER_FLOOR_MS).toBe(1_000);
    expect(RETRY_AFTER_CAP_MS).toBe(60_000);
  });
});

describe("planRateLimitRetry", () => {
  it("applies 1s floor when Retry-After is 0", () => {
    expect(planRateLimitRetry(1, "0")).toEqual({ kind: "retry", waitMs: 1_000 });
  });

  it("uses parsed Retry-After seconds up to the 60s cap", () => {
    expect(planRateLimitRetry(1, "5")).toEqual({ kind: "retry", waitMs: 5_000 });
    expect(planRateLimitRetry(2, "60")).toEqual({ kind: "retry", waitMs: 60_000 });
  });

  it("fails immediately without sleeping when Retry-After exceeds 60s", () => {
    expect(planRateLimitRetry(1, "61")).toEqual({
      kind: "fail",
      error: {
        exitCode: 3,
        code: "RATE_LIMITED",
        message: "Rate limited: Retry-After 61s exceeds 60s cap",
      },
    });
    expect(planRateLimitRetry(1, "120")).toEqual({
      kind: "fail",
      error: {
        exitCode: 3,
        code: "RATE_LIMITED",
        message: "Rate limited: Retry-After 120s exceeds 60s cap",
      },
    });
  });

  it("falls back to linear attempt backoff when Retry-After is missing or invalid", () => {
    expect(planRateLimitRetry(1, undefined)).toEqual({ kind: "retry", waitMs: 1_000 });
    expect(planRateLimitRetry(2, "not-a-number")).toEqual({ kind: "retry", waitMs: 2_000 });
    expect(planRateLimitRetry(2, "-5")).toEqual({ kind: "retry", waitMs: 2_000 });
  });

  it("fails without sleeping once max attempts (3) are exhausted", () => {
    expect(planRateLimitRetry(3, "2")).toEqual({
      kind: "fail",
      error: {
        exitCode: 3,
        code: "RATE_LIMITED",
        message: "Rate limited after max retries",
      },
    });
  });
});

describe("classifyResponse", () => {
  it("returns json for 2xx responses with application/json content-type", () => {
    expect(classifyResponse(200, { ok: true }, "application/json; charset=utf-8", "/me")).toEqual({
      ok: true,
      value: { kind: "json", body: { ok: true } },
    });
  });

  it("returns empty for 204 and non-JSON 2xx responses", () => {
    expect(classifyResponse(204, undefined, undefined, "/me/player/pause")).toEqual({
      ok: true,
      value: { kind: "empty" },
    });
    expect(classifyResponse(200, "OK", "text/plain", "/me/player/pause")).toEqual({
      ok: true,
      value: { kind: "empty" },
    });
  });

  it("maps 403, 404, 429, and 5xx deterministically to HttpError", () => {
    expect(classifyResponse(403, undefined, "application/json", "/me")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "FORBIDDEN", message: "Spotify API error 403: /me" },
    });
    expect(classifyResponse(404, undefined, "application/json", "/tracks/missing")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "NOT_FOUND", message: "Spotify API error 404: /tracks/missing" },
    });
    expect(classifyResponse(429, undefined, "application/json", "/me")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "RATE_LIMITED", message: "Rate limited after max retries" },
    });
    expect(classifyResponse(500, undefined, "application/json", "/me")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Spotify API error 500: /me" },
    });
  });
});
