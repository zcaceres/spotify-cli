import { describe, expect, it } from "bun:test";
import type { FetchFn, RequestOptions } from "../../api/client.js";
import { apiError, authError, ErrorCode, networkError } from "../../errors.js";
import { createRealSpotifyCatalog } from "./real-catalog.ts";

function createFakeFetch(handler: (path: string, options?: RequestOptions) => unknown | Promise<unknown>): {
  fetch: FetchFn;
  calls: Array<{ path: string; options?: RequestOptions }>;
} {
  const calls: Array<{ path: string; options?: RequestOptions }> = [];
  const fetch: FetchFn = async <T = unknown>(path: string, options?: RequestOptions): Promise<T> => {
    calls.push(options !== undefined ? { path, options } : { path });
    return (await handler(path, options)) as T;
  };
  return { fetch, calls };
}

describe("createRealSpotifyCatalog", () => {
  it("routes catalog reads, library mutations, following, and top items to expected Spotify paths and params", async () => {
    const { fetch, calls } = createFakeFetch(() => ({ ok: true }));
    const catalog = createRealSpotifyCatalog(fetch);

    await catalog.searchCatalog({ query: "daft punk", types: ["track", "audiobook"], limit: 5, offset: 0 });
    await catalog.listArtistAlbums("ar1", { includeGroups: ["album", "single"], limit: 10 });
    await catalog.listShowEpisodes("sh1", { limit: 5 });
    await catalog.listAudiobookChapters("ab1", { limit: 5, offset: 1 });
    await catalog.listFollowedArtists({ limit: 20, after: "ar0" });
    await catalog.saveLibraryItems(["spotify:track:t1", "spotify:track:t2"]);
    await catalog.removeLibraryItems(["spotify:audiobook:ab1"]);
    await catalog.getTopItems({ type: "tracks", timeRange: "short_term", limit: 10 });
    await catalog.getRecommendations({ seedTracks: ["t1"], seedGenres: ["pop"], limit: 15 });

    expect(calls).toEqual([
      { path: "/search", options: { params: { q: "daft punk", type: "track,audiobook", limit: 5, offset: 0 } } },
      { path: "/artists/ar1/albums", options: { params: { include_groups: "album,single", limit: 10 } } },
      { path: "/shows/sh1/episodes", options: { params: { limit: 5 } } },
      { path: "/audiobooks/ab1/chapters", options: { params: { limit: 5, offset: 1 } } },
      { path: "/me/following", options: { params: { type: "artist", limit: 20, after: "ar0" } } },
      { path: "/me/library", options: { method: "PUT", params: { uris: "spotify:track:t1,spotify:track:t2" } } },
      { path: "/me/library", options: { method: "DELETE", params: { uris: "spotify:audiobook:ab1" } } },
      { path: "/me/top/tracks", options: { params: { time_range: "short_term", limit: 10 } } },
      { path: "/recommendations", options: { params: { seed_tracks: "t1", seed_genres: "pop", limit: 15 } } },
    ]);
  });

  it("uses limit=10 on searchTopCatalogItem to skip leading null slots and handles SimplifiedEpisodeObject & audiobooks", async () => {
    const rawAudiobooks = [null, { id: "ab1", name: "DDIA", authors: [{ name: "Martin Kleppmann" }] }];
    const { fetch, calls } = createFakeFetch((path, options) => {
      if (path === "/search" && options?.params?.type === "audiobook") {
        const limit = Number(options.params.limit ?? 20);
        return { audiobooks: { items: rawAudiobooks.slice(0, limit) } };
      }
      if (path === "/search" && options?.params?.type === "episode") {
        return { episodes: { items: [{ id: "ep1", name: "Ep 1" }] } };
      }
      return undefined;
    });
    const catalog = createRealSpotifyCatalog(fetch);

    expect(await catalog.searchTopCatalogItem("ddia", "audiobook")).toEqual({
      ok: true,
      value: { type: "audiobook", id: "ab1", name: "DDIA", authors: "Martin Kleppmann" },
    });
    expect(Number(calls[0]?.options?.params?.limit)).toBe(10);

    expect(await catalog.searchTopCatalogItem("ep", "episode")).toEqual({
      ok: true,
      value: { type: "episode", id: "ep1", name: "Ep 1", show: "unknown" },
    });
  });

  it("returns API_ERROR from searchTopCatalogItem when /search returns malformed payloads instead of collapsing to undefined", async () => {
    const payloads: unknown[] = [
      null,
      "not-an-object",
      { broken: true },
      { tracks: { items: "not-an-array" } },
      { tracks: { items: [null, { id: "t1" }] } },
    ];

    for (const payload of payloads) {
      const { fetch } = createFakeFetch(() => payload);
      const catalog = createRealSpotifyCatalog(fetch);
      expect(await catalog.searchTopCatalogItem("test", "track")).toEqual({
        ok: false,
        error: { exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" },
      });
    }

    const { fetch: emptyFetch } = createFakeFetch(() => ({ tracks: { items: [null] } }));
    expect(await createRealSpotifyCatalog(emptyFetch).searchTopCatalogItem("test", "track")).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("maps 403/404 on audio-features & recommendations to DEPRECATED, preserves FORBIDDEN/RATE_LIMITED/NOT_FOUND/NETWORK_ERROR, and rethrows auth errors (CL-12)", async () => {
    const { fetch } = createFakeFetch((path) => {
      if (path === "/audio-features/t1") throw apiError("Forbidden", { code: ErrorCode.FORBIDDEN, status: 403 });
      if (path === "/recommendations") throw apiError("Not Found", { code: ErrorCode.NOT_FOUND, status: 404 });
      if (path === "/tracks/forb") throw apiError("Insufficient scope", { code: ErrorCode.FORBIDDEN, status: 403 });
      if (path === "/tracks/rl") throw apiError("Rate limited", { code: ErrorCode.RATE_LIMITED, status: 429 });
      if (path === "/tracks/net") throw networkError("Timed out");
      throw authError("Not logged in");
    });
    const catalog = createRealSpotifyCatalog(fetch);

    const feat = await catalog.getAudioFeatures("t1");
    expect(feat.ok).toBe(false);
    if (!feat.ok) expect(feat.error.code).toBe("DEPRECATED");

    const rec = await catalog.getRecommendations({ seedGenres: ["pop"] });
    expect(rec.ok).toBe(false);
    if (!rec.ok) expect(rec.error.code).toBe("DEPRECATED");

    expect(await catalog.getTrack("forb")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "FORBIDDEN", message: "Insufficient scope" },
    });
    expect(await catalog.getTrack("rl")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "RATE_LIMITED", message: "Rate limited" },
    });
    expect(await catalog.getTrack("net")).toEqual({
      ok: false,
      error: { exitCode: 4, code: "NETWORK_ERROR", message: "Timed out" },
    });
    await expect(catalog.getTrack("auth")).rejects.toThrow(/Not logged in/);
  });
});
