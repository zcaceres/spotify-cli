import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CACHE_TTL_MS, EMPTY_METADATA_CACHE } from "../../cache/nouns.ts";
import { putCacheEntry } from "../../cache/verbs.ts";
import type { ItemSummary } from "../../shared/entity.ts";
import { err } from "../../shared/types.ts";
import { createCacheSession, createRealCacheStore } from "./real-cache.ts";

const T0 = 1_767_603_600_000;

const trackSummary: ItemSummary = {
  type: "track",
  id: "4cOdK2wGLETKBW3PvgPWqT",
  name: "Never Gonna Give You Up",
  artist: "Rick Astley",
  album: "Whenever You Need Somebody",
};

const episodeSummary: ItemSummary = {
  type: "episode",
  id: "512ojhOuo1ktJprKbVcKyQ",
  name: "Episode 1: Distributed Systems",
  show: "Systems Podcast",
};

describe("createRealCacheStore (CA-1..CA-4, D8, D48, I4, I10)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "spotify-cli-cache-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("returns missing when cache.json does not exist and deletes idempotently", async () => {
    const store = createRealCacheStore({ configDir: join(tempDir, "nested") });
    expect(await store.readCache()).toEqual({ kind: "missing" });
    expect(await store.deleteCache()).toEqual({ ok: true, value: undefined });
  });

  it("writes v2 cache.json atomically with 0o600 permissions inside a 0o700 directory and round-trips", async () => {
    const configDir = join(tempDir, "config");
    const store = createRealCacheStore({ configDir });
    const data = putCacheEntry(EMPTY_METADATA_CACHE, trackSummary, T0);

    const written = await store.writeCache(data);
    expect(written).toEqual({ ok: true, value: undefined });

    const dirStats = await stat(configDir);
    const fileStats = await stat(join(configDir, "cache.json"));
    expect(dirStats.mode & 0o777).toBe(0o700);
    expect(fileStats.mode & 0o777).toBe(0o600);

    expect(await store.readCache()).toEqual({ kind: "present", data });

    expect(await store.deleteCache()).toEqual({ ok: true, value: undefined });
    expect(await store.readCache()).toEqual({ kind: "missing" });
  });

  it("reports corrupted on invalid JSON and legacy v1 schema files", async () => {
    const store = createRealCacheStore({ configDir: tempDir });
    await writeFile(join(tempDir, "cache.json"), "{bad json", "utf8");
    expect(await store.readCache()).toEqual({ kind: "corrupted", reason: "Invalid JSON in metadata cache" });

    await writeFile(
      join(tempDir, "cache.json"),
      JSON.stringify({ version: 1, entries: { "4cOdK2wGLETKBW3PvgPWqT": { summary: trackSummary, accessedAt: T0 } } }),
      "utf8",
    );
    expect(await store.readCache()).toEqual({ kind: "corrupted", reason: "Invalid metadata cache schema" });
  });

  it("returns API_ERROR when deleting cache.json fails at the OS level", async () => {
    const store = createRealCacheStore({ configDir: tempDir });
    // Creating a directory at cache.json causes unlink() to fail with EISDIR/EPERM across platforms
    await mkdir(join(tempDir, "cache.json"));
    const deleted = await store.deleteCache();
    expect(deleted.ok).toBe(false);
    if (!deleted.ok) {
      expect(deleted.error.exitCode).toBe(3);
      expect(deleted.error.code).toBe("API_ERROR");
    }
  });

  it("cleans up temporary .cache.tmp.* files when atomic rename fails", async () => {
    const store = createRealCacheStore({ configDir: tempDir });
    const data = putCacheEntry(EMPTY_METADATA_CACHE, trackSummary, T0);
    // Creating a directory at cache.json causes rename(tmpPath, cachePath) to fail with EISDIR/EPERM
    await mkdir(join(tempDir, "cache.json"));

    const written = await store.writeCache(data);
    expect(written.ok).toBe(false);
    if (!written.ok) {
      expect(written.error.exitCode).toBe(3);
      expect(written.error.code).toBe("API_ERROR");
    }

    const leftoverTmpFiles = (await readdir(tempDir)).filter((name) => name.startsWith(".cache.tmp."));
    expect(leftoverTmpFiles).toEqual([]);
  });

  it("supports single-flush batching, 30-day TTL expiry, best-effort flush swallowing, and pure --no-cache bypass", async () => {
    const store = createRealCacheStore({ configDir: tempDir });
    let reads = 0;
    let writes = 0;
    let nowMs = T0;

    const trackedPorts = {
      readCache: async () => {
        reads += 1;
        return store.readCache();
      },
      writeCache: async (data: typeof EMPTY_METADATA_CACHE) => {
        writes += 1;
        return store.writeCache(data);
      },
      now: () => nowMs,
    };

    // Single flush for multiple puts
    const s1 = createCacheSession(trackedPorts, false);
    await s1.putMany([trackSummary, episodeSummary]);
    await s1.flush();
    expect(reads).toBe(1);
    expect(writes).toBe(1);

    // Pure --no-cache bypass performs 0 reads and 0 writes
    const bypassed = createCacheSession(trackedPorts, true);
    expect(await bypassed.get("track", trackSummary.id)).toBeUndefined();
    await bypassed.put(trackSummary);
    await bypassed.flush();
    expect(reads).toBe(1);
    expect(writes).toBe(1);

    // Warm hit returns summary and flushes once
    const s2 = createCacheSession(trackedPorts, false);
    expect(await s2.get("track", trackSummary.id)).toEqual(trackSummary);
    await s2.flush();
    expect(reads).toBe(2);
    expect(writes).toBe(2);

    // After 30 days, entry expires
    nowMs = T0 + CACHE_TTL_MS;
    const s3 = createCacheSession(trackedPorts, false);
    expect(await s3.get("track", trackSummary.id)).toBeUndefined();
    await s3.flush();
    expect(writes).toBe(2); // not dirty -> 0 writes

    // Write failure is swallowed best-effort
    const failing = createCacheSession(
      {
        readCache: store.readCache,
        writeCache: async () => err({ exitCode: 3, code: "API_ERROR", message: "disk full" }),
        now: () => nowMs,
      },
      false,
    );
    await failing.put(trackSummary);
    await expect(failing.flush()).resolves.toBeUndefined();
  });
});
