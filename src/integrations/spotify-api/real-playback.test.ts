import { describe, expect, it } from "bun:test";
import type { FetchFn, RequestOptions } from "../../api/client.js";
import { apiError, authError, ErrorCode } from "../../errors.js";
import { createRealSpotifyPlayback } from "./real-playback.ts";

type RecordedCall = { path: string; options: RequestOptions | undefined };

function createFakeFetch(responder: (path: string, options?: RequestOptions) => unknown | Promise<unknown>): {
  fetch: FetchFn;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetch: FetchFn = async <T = unknown>(path: string, options?: RequestOptions): Promise<T> => {
    calls.push({ path, options });
    return (await responder(path, options)) as T;
  };
  return { fetch, calls };
}

describe("createRealSpotifyPlayback", () => {
  it("passes additional_types=track,episode on playback state and currently playing (D26)", async () => {
    const { fetch, calls } = createFakeFetch(() => undefined);
    const playback = createRealSpotifyPlayback(fetch);

    const stateRes = await playback.getPlaybackState();
    const nowRes = await playback.getCurrentlyPlaying();

    expect(stateRes).toEqual({ ok: true, value: undefined });
    expect(nowRes).toEqual({ ok: true, value: undefined });
    expect(calls).toEqual([
      { path: "/me/player", options: { params: { additional_types: "track,episode" } } },
      { path: "/me/player/currently-playing", options: { params: { additional_types: "track,episode" } } },
    ]);
  });

  it("maps NO_ACTIVE_DEVICE and PREMIUM_REQUIRED into PlaybackError while propagating auth errors (D29)", async () => {
    const noDevice = createRealSpotifyPlayback(
      createFakeFetch(() => {
        throw apiError("No active device found", { code: ErrorCode.NO_ACTIVE_DEVICE, status: 404 });
      }).fetch,
    );
    expect(await noDevice.pausePlayback()).toEqual({
      ok: false,
      error: { exitCode: 3, code: "NO_ACTIVE_DEVICE", message: "No active device found" },
    });

    const premium = createRealSpotifyPlayback(
      createFakeFetch(() => {
        throw apiError("Premium required", { code: ErrorCode.PREMIUM_REQUIRED, status: 403 });
      }).fetch,
    );
    expect(await premium.setVolume({ volumePercent: 50 })).toEqual({
      ok: false,
      error: { exitCode: 3, code: "PREMIUM_REQUIRED", message: "Premium required" },
    });

    const unauthed = createRealSpotifyPlayback(
      createFakeFetch(() => {
        throw authError("Not logged in", ErrorCode.NOT_LOGGED_IN);
      }).fetch,
    );
    await expect(unauthed.pausePlayback()).rejects.toThrow("Not logged in");
  });

  it("sends expected bodies/params for startPlayback, transferPlayback, addToQueue, searchTopItem, and lookupItemSummary", async () => {
    const { fetch, calls } = createFakeFetch((path) => {
      if (path === "/search") {
        return {
          episodes: {
            items: [{ id: "ep1", name: "Ep 1", show: { name: "Show 1" } }],
          },
        };
      }
      if (path === "/tracks/t1") {
        return { id: "t1", name: "Song 1", artists: [{ name: "Artist 1" }], album: { name: "Album 1" } };
      }
      return undefined;
    });
    const playback = createRealSpotifyPlayback(fetch);

    await playback.startPlayback({ contextUri: "spotify:album:a1", offset: { position: 2 }, deviceId: "d1" });
    await playback.transferPlayback({ deviceId: "d2", play: false });
    await playback.addToQueue({ uri: "spotify:episode:ep1", deviceId: "d1" });
    const searched = await playback.searchTopItem("ep 1", "episode");
    const lookedUp = await playback.lookupItemSummary("track", "t1");

    expect(searched).toEqual({ ok: true, value: { type: "episode", id: "ep1", name: "Ep 1", show: "Show 1" } });
    expect(lookedUp).toEqual({
      ok: true,
      value: { type: "track", id: "t1", name: "Song 1", artist: "Artist 1", album: "Album 1" },
    });
    expect(calls[0]).toEqual({
      path: "/me/player/play",
      options: {
        method: "PUT",
        params: { device_id: "d1" },
        body: { context_uri: "spotify:album:a1", offset: { position: 2 } },
      },
    });
    expect(calls[1]).toEqual({
      path: "/me/player",
      options: { method: "PUT", body: { device_ids: ["d2"], play: false } },
    });
    expect(calls[2]).toEqual({
      path: "/me/player/queue",
      options: { method: "POST", params: { uri: "spotify:episode:ep1", device_id: "d1" } },
    });
  });

  it("parses SimplifiedEpisodeObject without show from /search while preserving show.name on /episodes/{id}", async () => {
    const { fetch } = createFakeFetch((path) => {
      if (path === "/search") {
        return {
          episodes: {
            items: [
              {
                id: "512ojhOuo1ktJprKbVcKyQ",
                name: "How Sound Works",
                uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
                type: "episode",
                duration_ms: 1800000,
              },
            ],
          },
        };
      }
      if (path === "/episodes/512ojhOuo1ktJprKbVcKyQ") {
        return {
          id: "512ojhOuo1ktJprKbVcKyQ",
          name: "How Sound Works",
          show: { name: "Science Podcast" },
        };
      }
      return undefined;
    });
    const playback = createRealSpotifyPlayback(fetch);

    const searched = await playback.searchTopItem("How Sound Works", "episode");
    const lookedUp = await playback.lookupItemSummary("episode", "512ojhOuo1ktJprKbVcKyQ");

    expect(searched).toEqual({
      ok: true,
      value: {
        type: "episode",
        id: "512ojhOuo1ktJprKbVcKyQ",
        name: "How Sound Works",
        show: "unknown",
      },
    });
    expect(lookedUp).toEqual({
      ok: true,
      value: {
        type: "episode",
        id: "512ojhOuo1ktJprKbVcKyQ",
        name: "How Sound Works",
        show: "Science Podcast",
      },
    });
  });

  it("requests limit=10 on searchTopItem to skip leading null playlist slots (PB-6, D2, I2)", async () => {
    const rawItems = [null, { id: "pl1", name: "Top Hits", owner: { display_name: "Spotify" } }];
    const { fetch, calls } = createFakeFetch((path, options) => {
      if (path === "/search" && options?.params?.type === "playlist") {
        const limit = Number(options.params.limit ?? 20);
        return { playlists: { items: rawItems.slice(0, limit) } };
      }
      return undefined;
    });
    const playback = createRealSpotifyPlayback(fetch);

    expect(await playback.searchTopItem("Top Hits", "playlist")).toEqual({
      ok: true,
      value: { type: "playlist", id: "pl1", name: "Top Hits", owner: "Spotify" },
    });
    expect(Number(calls[0]?.options?.params?.limit)).toBe(10);
  });

  it("returns API_ERROR from searchTopItem when /search returns malformed payloads instead of collapsing to undefined (D5, I2)", async () => {
    const malformedPayloads: unknown[] = [
      null,
      "not-an-object",
      { broken: true },
      { tracks: { items: "not-an-array" } },
      { tracks: { items: [null, { id: "t1" }] } },
    ];

    for (const payload of malformedPayloads) {
      const playback = createRealSpotifyPlayback(createFakeFetch(() => payload).fetch);
      expect(await playback.searchTopItem("test", "track")).toEqual({
        ok: false,
        error: { exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" },
      });
    }

    const emptyPlayback = createRealSpotifyPlayback(createFakeFetch(() => ({ tracks: { items: [null] } })).fetch);
    expect(await emptyPlayback.searchTopItem("test", "track")).toEqual({ ok: true, value: undefined });
  });
});
