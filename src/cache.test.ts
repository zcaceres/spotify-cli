import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cacheGet, cachePut, flushCache, resetCache, setCachePath } from "./cache.js";
import { CACHE_PATH } from "./config.js";
import type { ItemSummary } from "./resolve.js";

let tempDir: string;
let testCachePath: string;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "spotify-cli-cache-"));
  testCachePath = join(tempDir, "cache.json");
  setCachePath(testCachePath);
});

afterEach(() => {
  setCachePath(CACHE_PATH);
  rmSync(tempDir, { recursive: true, force: true });
});

const trackSummary: ItemSummary = {
  type: "track",
  id: "abc123",
  name: "Test Track",
  artist: "Test Artist",
  album: "Test Album",
};

describe("cache", () => {
  test("returns undefined for missing entry", () => {
    expect(cacheGet("nonexistent")).toBeUndefined();
  });

  test("stores and retrieves entry", () => {
    cachePut(trackSummary);
    const result = cacheGet("abc123");
    expect(result).toEqual(trackSummary);
  });

  test("flushCache writes to disk", () => {
    cachePut(trackSummary);
    flushCache();
    expect(existsSync(testCachePath)).toBe(true);
    const raw = JSON.parse(readFileSync(testCachePath, "utf-8"));
    expect(raw.version).toBe(1);
    expect(raw.entries.abc123.summary).toEqual(trackSummary);
  });

  test("loads from disk on first access", () => {
    const dir = dirname(testCachePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const data = {
      version: 1,
      entries: {
        xyz789: { summary: { ...trackSummary, id: "xyz789" }, accessedAt: Date.now() },
      },
    };
    writeFileSync(testCachePath, JSON.stringify(data), "utf-8");

    resetCache();
    const result = cacheGet("xyz789");
    expect(result).toBeDefined();
    expect(result?.id).toBe("xyz789");
  });

  test("handles corrupt cache file gracefully", () => {
    const dir = dirname(testCachePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(testCachePath, "not valid json{{{", "utf-8");

    resetCache();
    expect(cacheGet("anything")).toBeUndefined();
  });

  test("evicts oldest entries when exceeding max size", () => {
    for (let i = 0; i < 505; i++) {
      cachePut({ type: "artist", id: `id${i}`, name: `Artist ${i}` });
    }
    flushCache();
    const raw = JSON.parse(readFileSync(testCachePath, "utf-8"));
    const count = Object.keys(raw.entries).length;
    expect(count).toBeLessThanOrEqual(500);
  });

  test("evicts least recently accessed entries, not most recently added", () => {
    for (let i = 0; i < 500; i++) {
      cachePut({ type: "artist", id: `old${i}`, name: `Old ${i}` });
    }
    cacheGet("old0");
    for (let i = 0; i < 10; i++) {
      cachePut({ type: "artist", id: `new${i}`, name: `New ${i}` });
    }
    flushCache();
    const raw = JSON.parse(readFileSync(testCachePath, "utf-8"));
    expect(raw.entries.old0).toBeDefined();
    expect(raw.entries.new0).toBeDefined();
    expect(raw.entries.new9).toBeDefined();
    expect(Object.keys(raw.entries).length).toBeLessThanOrEqual(500);
  });

  test("cacheGet updates accessedAt timestamp", () => {
    cachePut(trackSummary);
    flushCache();
    const before = JSON.parse(readFileSync(testCachePath, "utf-8"));
    const firstAccess = before.entries.abc123.accessedAt;

    resetCache();
    cacheGet("abc123");
    flushCache();
    const after = JSON.parse(readFileSync(testCachePath, "utf-8"));
    expect(after.entries.abc123.accessedAt).toBeGreaterThanOrEqual(firstAccess);
  });

  test("cachePut overwrites existing entry", () => {
    cachePut(trackSummary);
    const updated = { ...trackSummary, name: "Updated Track" };
    cachePut(updated);
    const result = cacheGet("abc123");
    expect(result?.name).toBe("Updated Track");
  });

  test("flushCache is no-op when nothing is dirty", () => {
    flushCache();
    expect(existsSync(testCachePath)).toBe(false);
  });

  test("flushCache preserves dirty flag on write failure", () => {
    cachePut(trackSummary);
    const dir = dirname(testCachePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    rmSync(testCachePath, { force: true });
    mkdirSync(testCachePath, { recursive: true });

    flushCache();

    rmSync(testCachePath, { recursive: true, force: true });

    flushCache();
    expect(existsSync(testCachePath)).toBe(true);
    const raw = JSON.parse(readFileSync(testCachePath, "utf-8"));
    expect(raw.entries.abc123).toBeDefined();
  });

  test("handles cache file with wrong version", () => {
    const dir = dirname(testCachePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(testCachePath, JSON.stringify({ version: 99, entries: {} }), "utf-8");

    resetCache();
    expect(cacheGet("anything")).toBeUndefined();
  });

  test("handles cache file with missing entries field", () => {
    const dir = dirname(testCachePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(testCachePath, JSON.stringify({ version: 1 }), "utf-8");

    resetCache();
    expect(cacheGet("anything")).toBeUndefined();
  });

  test("multiple put-get cycles work correctly", () => {
    const items: ItemSummary[] = [
      { type: "track", id: "t1", name: "Track 1", artist: "A1", album: "Al1" },
      { type: "album", id: "a1", name: "Album 1", artist: "A2" },
      { type: "artist", id: "ar1", name: "Artist 1" },
    ];
    for (const item of items) cachePut(item);
    expect(cacheGet("t1")?.name).toBe("Track 1");
    expect(cacheGet("a1")?.name).toBe("Album 1");
    expect(cacheGet("ar1")?.name).toBe("Artist 1");
    expect(cacheGet("nonexistent")).toBeUndefined();
  });

  test("roundtrips through disk correctly", () => {
    cachePut(trackSummary);
    cachePut({ type: "artist", id: "art1", name: "Artist One" });
    flushCache();

    resetCache();
    expect(cacheGet("abc123")).toEqual(trackSummary);
    expect(cacheGet("art1")?.name).toBe("Artist One");
  });
});
