import { describe, expect, it } from "bun:test";
import { CACHE_TTL_MS, EMPTY_METADATA_CACHE } from "../cache/nouns.ts";
import { putCacheEntry } from "../cache/verbs.ts";
import { ErrorCode, ExitCode, SpotifyCliError } from "../errors.js";
import { formatCacheClear, formatCacheStatus } from "../formatters.js";
import { createLocalStoreMock } from "../integrations/local-store/mock.ts";
import { createCacheCommands } from "./cache.ts";
import type { ParsedArgs } from "./index.js";

const T0 = 1_767_603_600_000;

function makeArgs(positional: string[] = [], flags: Record<string, string> = {}): ParsedArgs {
  return { positional, flags, multiFlags: {} };
}

describe("cache commands (CA-3, CA-4, D1, D13, D47-D49, I1, I7, I10)", () => {
  it("reports empty, ready (with expired count), and corrupted Cache Status with JSON/--text parity", async () => {
    const store = createLocalStoreMock();
    let nowMs = T0;
    const emitted: unknown[] = [];
    const { cacheStatusCommand } = createCacheCommands({
      readCache: store.readCache,
      deleteCache: store.deleteCache,
      now: () => nowMs,
      writeOutput: (data) => emitted.push(data),
    });

    await cacheStatusCommand(makeArgs());
    expect(emitted[0]).toEqual({
      status: "empty",
      entries: 0,
      expired_entries: 0,
      max_entries: 500,
      ttl_days: 30,
      path: "~/.spotify-cli/cache.json",
    });
    expect(formatCacheStatus(emitted[0])).toBe(
      "Cache status: empty\nEntries: 0 / 500 (expired: 0)\nTTL: 30 days\nPath: ~/.spotify-cli/cache.json",
    );

    let data = putCacheEntry(
      EMPTY_METADATA_CACHE,
      { type: "track", id: "t1", name: "Track 1", artist: "Artist 1", album: "Album 1" },
      T0,
    );
    data = putCacheEntry(data, { type: "artist", id: "a1", name: "Artist 1" }, T0 + 15 * 24 * 60 * 60 * 1000);
    await store.writeCache(data);
    nowMs = T0 + CACHE_TTL_MS;

    await cacheStatusCommand(makeArgs());
    expect(emitted[1]).toEqual({
      status: "ready",
      entries: 2,
      expired_entries: 1,
      max_entries: 500,
      ttl_days: 30,
      path: "~/.spotify-cli/cache.json",
    });
    expect(formatCacheStatus(emitted[1])).toBe(
      "Cache status: ready\nEntries: 2 / 500 (expired: 1)\nTTL: 30 days\nPath: ~/.spotify-cli/cache.json",
    );

    store.corruptCache();
    await cacheStatusCommand(makeArgs());
    expect(emitted[2]).toEqual({
      status: "corrupted",
      entries: 0,
      expired_entries: 0,
      max_entries: 500,
      ttl_days: 30,
      path: "~/.spotify-cli/cache.json",
    });
  });

  it("clears cache idempotently across missing, populated, and corrupted states and surfaces OS delete failure", async () => {
    const store = createLocalStoreMock();
    const emitted: unknown[] = [];
    const { cacheClearCommand } = createCacheCommands({
      readCache: store.readCache,
      deleteCache: store.deleteCache,
      now: () => T0,
      writeOutput: (data) => emitted.push(data),
    });

    await cacheClearCommand(makeArgs());
    expect(emitted[0]).toEqual({ status: "cleared", cleared_entries: 0 });
    expect(formatCacheClear(emitted[0])).toBe("Cleared metadata cache (0 entries)");

    await store.writeCache(putCacheEntry(EMPTY_METADATA_CACHE, { type: "artist", id: "a1", name: "Artist 1" }, T0));
    await cacheClearCommand(makeArgs());
    expect(emitted[1]).toEqual({ status: "cleared", cleared_entries: 1 });
    expect(formatCacheClear(emitted[1])).toBe("Cleared metadata cache (1 entry)");

    store.corruptCache();
    await cacheClearCommand(makeArgs());
    expect(emitted[2]).toEqual({ status: "cleared", cleared_entries: 0 });

    await store.writeCache(putCacheEntry(EMPTY_METADATA_CACHE, { type: "artist", id: "a2", name: "Artist 2" }, T0));
    store.failNextCacheDelete();
    try {
      await cacheClearCommand(makeArgs());
      expect.unreachable("should have thrown API_ERROR");
    } catch (error) {
      expect(error).toBeInstanceOf(SpotifyCliError);
      const cliErr = error as SpotifyCliError;
      expect(cliErr.exitCode).toBe(ExitCode.API);
      expect(cliErr.details.code).toBe(ErrorCode.API_ERROR);
    }
  });

  it("rejects unknown flags and unexpected positional arguments on cache status and cache clear", async () => {
    const store = createLocalStoreMock();
    const { cacheStatusCommand, cacheClearCommand } = createCacheCommands({
      readCache: store.readCache,
      deleteCache: store.deleteCache,
      now: () => T0,
      writeOutput: () => {},
    });

    await expect(cacheStatusCommand(makeArgs(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(cacheStatusCommand(makeArgs([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(cacheClearCommand(makeArgs(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(cacheClearCommand(makeArgs([], { force: "" }))).rejects.toThrow(/Unknown argument: --force/);
  });
});
