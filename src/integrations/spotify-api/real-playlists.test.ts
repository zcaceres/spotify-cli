import { describe, expect, it } from "bun:test";
import type { FetchFn, RequestOptions } from "../../api/client.js";
import { apiError, authError, ErrorCode, networkError } from "../../errors.js";
import { createRealSpotifyPlaylists } from "./real-playlists.ts";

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

describe("createRealSpotifyPlaylists", () => {
  it("passes additional_types=track,episode on getPlaylist and listPlaylistItems (D33)", async () => {
    const { fetch, calls } = createFakeFetch(() => ({ ok: true }));
    const playlists = createRealSpotifyPlaylists(fetch);

    await playlists.getPlaylist("pl1");
    await playlists.listPlaylistItems("pl1", { limit: 50, offset: 10 });
    await playlists.listUserPlaylists({ limit: 20, offset: 0 });

    expect(calls).toEqual([
      { path: "/playlists/pl1", options: { params: { additional_types: "track,episode" } } },
      {
        path: "/playlists/pl1/items",
        options: { params: { additional_types: "track,episode", limit: 50, offset: 10 } },
      },
      { path: "/me/playlists", options: { params: { limit: 20, offset: 0 } } },
    ]);
  });

  it("sends Feb 2026 /items payloads for add, replace, remove, create, and update (D3, D35, D36, D37)", async () => {
    const { fetch, calls } = createFakeFetch((path, options) => {
      if (path.endsWith("/items")) return { snapshot_id: "snap_1" };
      if (path === "/me/playlists" && options?.method === "POST") return { id: "new_pl" };
      return undefined;
    });
    const playlists = createRealSpotifyPlaylists(fetch);

    expect(await playlists.createPlaylist({ name: "Mix", public: false, collaborative: true })).toEqual({
      ok: true,
      value: { id: "new_pl" },
    });
    expect(await playlists.updatePlaylist({ id: "pl1", name: "Renamed", description: "" })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await playlists.addPlaylistItems("pl1", ["spotify:track:t1"], 5)).toEqual({
      ok: true,
      value: { snapshot_id: "snap_1" },
    });
    expect(await playlists.replacePlaylistItems("pl1", [])).toEqual({
      ok: true,
      value: { snapshot_id: "snap_1" },
    });
    expect(await playlists.removePlaylistItems("pl1", ["spotify:track:t1"])).toEqual({
      ok: true,
      value: { snapshot_id: "snap_1" },
    });

    expect(calls).toEqual([
      { path: "/me/playlists", options: { method: "POST", body: { name: "Mix", public: false, collaborative: true } } },
      { path: "/playlists/pl1", options: { method: "PUT", body: { name: "Renamed", description: "" } } },
      { path: "/playlists/pl1/items", options: { method: "POST", body: { uris: ["spotify:track:t1"], position: 5 } } },
      { path: "/playlists/pl1/items", options: { method: "PUT", body: { uris: [] } } },
      {
        path: "/playlists/pl1/items",
        options: { method: "DELETE", body: { items: [{ uri: "spotify:track:t1" }] } },
      },
    ]);
  });

  it("parses SimplifiedEpisodeObject without show from /search and full EpisodeObject from /episodes/{id}", async () => {
    const { fetch } = createFakeFetch((path, options) => {
      if (path === "/search" && options?.params?.type === "episode") {
        return { episodes: { items: [{ id: "ep1", name: "Ep 1" }] } };
      }
      if (path === "/search" && options?.params?.type === "playlist") {
        return { playlists: { items: [null, { id: "pl1", name: "Hits", owner: { display_name: "Spotify" } }] } };
      }
      if (path === "/episodes/ep1") {
        return { id: "ep1", name: "Ep 1", show: { name: "Tech Show" } };
      }
      return undefined;
    });
    const playlists = createRealSpotifyPlaylists(fetch);

    expect(await playlists.searchTopPlaylistItem("ep", "episode")).toEqual({
      ok: true,
      value: { type: "episode", id: "ep1", name: "Ep 1", show: "unknown" },
    });
    expect(await playlists.lookupPlaylistItemSummary("episode", "ep1")).toEqual({
      ok: true,
      value: { type: "episode", id: "ep1", name: "Ep 1", show: "Tech Show" },
    });
    expect(await playlists.searchTopPlaylist("hits")).toEqual({
      ok: true,
      value: { type: "playlist", id: "pl1", name: "Hits", owner: "Spotify" },
    });
  });

  it("finds the first non-null playlist when Spotify returns leading null slots within params.limit (PL-1, PL-3, D34, I2)", async () => {
    const rawItems = [
      null,
      {
        id: "6IKQrtMc4c00YzONcUt7QH",
        name: "Chill  Vibes 2026 🌙",
        owner: { display_name: "Electro Posé", id: "electroposé" },
      },
      null,
    ];
    const { fetch, calls } = createFakeFetch((path, options) => {
      if (path === "/search" && options?.params?.type === "playlist") {
        const limit = Number(options.params.limit ?? 20);
        return { playlists: { items: rawItems.slice(0, limit) } };
      }
      return undefined;
    });
    const playlists = createRealSpotifyPlaylists(fetch);

    expect(await playlists.searchTopPlaylist("chill vibes")).toEqual({
      ok: true,
      value: {
        type: "playlist",
        id: "6IKQrtMc4c00YzONcUt7QH",
        name: "Chill  Vibes 2026 🌙",
        owner: "Electro Posé",
      },
    });
    expect(Number(calls[0]?.options?.params?.limit)).toBeGreaterThan(1);
  });

  it("requests limit=10 on searchTopPlaylistItem to skip leading null search slots (I2)", async () => {
    const rawTracks = [null, { id: "t1", name: "Song 1", artists: [{ name: "Artist 1" }], album: { name: "Album 1" } }];
    const { fetch, calls } = createFakeFetch((path, options) => {
      if (path === "/search" && options?.params?.type === "track") {
        const limit = Number(options.params.limit ?? 20);
        return { tracks: { items: rawTracks.slice(0, limit) } };
      }
      return undefined;
    });
    const playlists = createRealSpotifyPlaylists(fetch);

    expect(await playlists.searchTopPlaylistItem("Song 1", "track")).toEqual({
      ok: true,
      value: { type: "track", id: "t1", name: "Song 1", artist: "Artist 1", album: "Album 1" },
    });
    expect(Number(calls[0]?.options?.params?.limit)).toBe(10);
  });

  it("returns API_ERROR from searchTopPlaylist and searchTopPlaylistItem on malformed /search payloads (D5, I2)", async () => {
    const malformedPlaylistPayloads: unknown[] = [
      null,
      { broken: true },
      { playlists: { items: "bad" } },
      { playlists: { items: [null, { id: "pl1" }] } },
    ];
    for (const payload of malformedPlaylistPayloads) {
      const playlists = createRealSpotifyPlaylists(createFakeFetch(() => payload).fetch);
      expect(await playlists.searchTopPlaylist("hits")).toEqual({
        ok: false,
        error: { exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" },
      });
    }

    const malformedTrackPayloads: unknown[] = [null, { broken: true }, { tracks: { items: [null, { id: "t1" }] } }];
    for (const payload of malformedTrackPayloads) {
      const playlists = createRealSpotifyPlaylists(createFakeFetch(() => payload).fetch);
      expect(await playlists.searchTopPlaylistItem("song", "track")).toEqual({
        ok: false,
        error: { exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" },
      });
    }

    const emptyPlaylists = createRealSpotifyPlaylists(createFakeFetch(() => ({ playlists: { items: [null] } })).fetch);
    expect(await emptyPlaylists.searchTopPlaylist("hits")).toEqual({ ok: true, value: undefined });
  });

  it("maps 404, 403, 429 rate-limit, and network errors into PlaylistError while rethrowing auth errors", async () => {
    const { fetch } = createFakeFetch((path) => {
      if (path === "/playlists/notfound") throw apiError("Missing", { code: ErrorCode.NOT_FOUND });
      if (path === "/playlists/forbidden") throw apiError("Denied", { code: ErrorCode.FORBIDDEN });
      if (path === "/playlists/ratelimited")
        throw apiError("Rate limited", { code: ErrorCode.RATE_LIMITED, status: 429 });
      if (path === "/playlists/net") throw networkError("Timed out");
      throw authError("Not logged in");
    });
    const playlists = createRealSpotifyPlaylists(fetch);

    expect(await playlists.getPlaylist("notfound")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "NOT_FOUND", message: "Missing" },
    });
    expect(await playlists.getPlaylist("forbidden")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "FORBIDDEN", message: "Denied" },
    });
    expect(await playlists.getPlaylist("ratelimited")).toEqual({
      ok: false,
      error: { exitCode: 3, code: "RATE_LIMITED", message: "Rate limited" },
    });
    expect(await playlists.getPlaylist("net")).toEqual({
      ok: false,
      error: { exitCode: 4, code: "NETWORK_ERROR", message: "Timed out" },
    });
    await expect(playlists.getPlaylist("auth")).rejects.toThrow(/Not logged in/);
  });
});
