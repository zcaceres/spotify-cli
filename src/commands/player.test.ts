import { describe, expect, test } from "bun:test";
import { ErrorCode, ExitCode, SpotifyCliError } from "../errors.js";
import { createLocalStoreMock } from "../integrations/local-store/mock.ts";
import { createCacheSession } from "../integrations/local-store/real-cache.ts";
import { createSpotifyApiMock } from "../integrations/spotify-api/mock.ts";
import type { ParsedArgs } from "./index.js";
import { createPlaybackCommands } from "./player.js";

function args(positional: string[] = [], flags: Record<string, string> = {}, noCache = false): ParsedArgs {
  return { positional, flags, multiFlags: {}, noCache };
}

function setup() {
  const api = createSpotifyApiMock();
  const store = createLocalStoreMock();
  let nowMs = 1_767_603_600_000;
  const outputs: unknown[] = [];
  const handlers = createPlaybackCommands({
    playback: api,
    writeOutput: (data) => {
      outputs.push(data);
    },
    createCacheSession: (bypass) =>
      createCacheSession(
        {
          readCache: store.readCache,
          writeCache: store.writeCache,
          now: () => nowMs,
        },
        bypass,
      ),
  });
  return {
    api,
    store,
    outputs,
    handlers,
    advanceMs: (delta: number) => {
      nowMs += delta;
    },
  };
}

describe("player state & now commands (PB-1, PB-12, D6, D26, D28)", () => {
  test("outputs full active playback state and queries additional_types=track,episode", async () => {
    const { api, outputs, handlers } = setup();
    await handlers.playerStateCommand(args());
    expect(api.lastQuery()).toBe("GET /me/player?additional_types=track,episode");
    expect(outputs[0]).toMatchObject({
      status: "playing",
      is_playing: true,
      currently_playing_type: "track",
      device: { id: "dev_macbook", is_active: true },
      shuffle_state: false,
      repeat_state: "off",
    });
  });

  test("outputs not_playing when idle (204) and handles episode/ad cleanly", async () => {
    const { api, outputs, handlers } = setup();
    api.setPlaybackMode("idle");
    await handlers.playerStateCommand(args());
    await handlers.nowCommand(args());
    expect(outputs).toEqual([{ status: "not_playing" }, { status: "not_playing" }]);

    api.setPlaybackMode("episode");
    await handlers.nowCommand(args());
    expect(outputs[2]).toMatchObject({
      status: "playing",
      currently_playing_type: "episode",
      item: { type: "episode", show: "Systems Podcast" },
    });

    api.setPlaybackMode("ad");
    await handlers.nowCommand(args());
    expect(outputs[3]).toEqual({
      status: "playing",
      is_playing: true,
      currently_playing_type: "ad",
      progress_ms: 5000,
      item: null,
    });
  });

  test("rejects malformed Spotify playback payload cleanly with API_ERROR (PB-12, I2)", async () => {
    const { api, handlers } = setup();
    api.setPlaybackMode("malformed");
    try {
      await handlers.playerStateCommand(args());
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(SpotifyCliError);
      if (!(e instanceof SpotifyCliError)) return;
      expect(e.exitCode).toBe(ExitCode.API);
      expect(e.details.code).toBe(ErrorCode.API_ERROR);
    }
  });
});

describe("play command (PB-5, PB-6, PB-7, D12, D13, D25)", () => {
  test("resumes playback with no options and rejects --offset on resume", async () => {
    const { api, outputs, handlers } = setup();
    await handlers.playCommand(args([], { device: "dev_1", position: "15000" }));
    expect(api.lastQuery()).toBe('PUT /me/player/play?device_id=dev_1 {"position_ms":15000}');
    expect(outputs[0]).toEqual({ status: "playing" });

    await expect(handlers.playCommand(args([], { offset: "2" }))).rejects.toThrow(/--offset requires/);
  });

  test("routes track URIs to uris and container share URLs/legacy URIs to context_uri with enrichment", async () => {
    const { api, outputs, handlers } = setup();

    await handlers.playCommand(args(["https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy?si=abc"], { offset: "1" }));
    expect(api.lastQuery()).toBe(
      'PUT /me/player/play {"context_uri":"spotify:album:4aawyAB9vmqN3uQ7FjRGTy","offset":{"position":1}}',
    );
    expect(outputs[0]).toMatchObject({
      status: "playing",
      uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
      items: [{ type: "album", name: "Global Warming" }],
    });

    await handlers.playCommand(args(["Never Gonna Give You Up"]));
    expect(outputs[1]).toMatchObject({
      status: "playing",
      uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
      searched: [{ query: "Never Gonna Give You Up" }],
    });
  });

  test("fails fast on conflicting target+--context, malformed URI, and 0-match query", async () => {
    const { api, handlers } = setup();

    await expect(
      handlers.playCommand(
        args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"], { context: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy" }),
      ),
    ).rejects.toThrow(/Cannot specify both/);

    await expect(handlers.playCommand(args(["spotify:track:"]))).rejects.toThrow(/Malformed Spotify URI/);

    api.queueSearchEmpty();
    try {
      await handlers.playCommand(args(["missing song"]));
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(SpotifyCliError);
      if (!(e instanceof SpotifyCliError)) return;
      expect(e.exitCode).toBe(ExitCode.API);
      expect(e.details.code).toBe(ErrorCode.NOT_FOUND);
    }
  });
});

describe("transport & transfer commands (PB-8, PB-9, PB-10, PB-12, D13, D29)", () => {
  test("pause, next, prev, seek, volume, shuffle, repeat emit structured output and validate strictly", async () => {
    const { api, outputs, handlers } = setup();

    await handlers.pauseCommand(args([], { device: "d1" }));
    await handlers.nextCommand(args());
    await handlers.prevCommand(args());
    await handlers.seekCommand(args(["45000"], { device: "d1" }));
    await handlers.volumeCommand(args(["75"]));
    await handlers.shuffleCommand(args(["on"]));
    await handlers.repeatCommand(args(["context"]));

    expect(outputs).toEqual([
      { status: "paused", device_id: "d1" },
      { status: "skipped_next" },
      { status: "skipped_previous" },
      { status: "seeked", position_ms: 45000, device_id: "d1" },
      { status: "volume_set", volume: 75 },
      { status: "shuffle_set", shuffle: true },
      { status: "repeat_set", repeat: "context" },
    ]);

    await expect(handlers.seekCommand(args(["3.14"]))).rejects.toThrow(/non-negative integer/);
    await expect(handlers.volumeCommand(args(["101"]))).rejects.toThrow(/between 0 and 100/);
    await expect(handlers.shuffleCommand(args(["yes"]))).rejects.toThrow(/Usage/);
    await expect(handlers.repeatCommand(args(["all"]))).rejects.toThrow(/Usage/);

    api.queuePlaybackReason(404, "NO_ACTIVE_DEVICE", "No active device found");
    try {
      await handlers.pauseCommand(args());
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(SpotifyCliError);
      if (!(e instanceof SpotifyCliError)) return;
      expect(e.exitCode).toBe(ExitCode.API);
      expect(e.details.code).toBe(ErrorCode.NO_ACTIVE_DEVICE);
    }
  });

  test("transfer honors bare --play, --play=true, --play=false, and omitted --play", async () => {
    const { api, outputs, handlers } = setup();

    await handlers.transferCommand(args(["dev_phone"]));
    expect(api.lastQuery()).toBe('PUT /me/player {"device_ids":["dev_phone"]}');

    await handlers.transferCommand(args(["dev_phone"], { play: "" }));
    expect(api.lastQuery()).toBe('PUT /me/player {"device_ids":["dev_phone"],"play":true}');

    await handlers.transferCommand(args(["dev_phone"], { play: "false" }));
    expect(api.lastQuery()).toBe('PUT /me/player {"device_ids":["dev_phone"],"play":false}');
    expect(outputs[2]).toEqual({ status: "transferred", device_id: "dev_phone", play: false });

    await expect(handlers.transferCommand(args())).rejects.toThrow(/Usage/);
  });
});

describe("queue, queue add, devices, and recent commands (PB-2, PB-3, PB-4, PB-11)", () => {
  test("queue add enriches tracks and episodes consistently and rejects container URIs", async () => {
    const { api, outputs, handlers } = setup();

    await handlers.queueAddCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(outputs[0]).toMatchObject({
      status: "added_to_queue",
      uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
      items: [{ type: "track", name: "Never Gonna Give You Up" }],
    });

    await handlers.queueAddCommand(args(["https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ"], { device: "d1" }));
    expect(api.lastQuery()).toBe("POST /me/player/queue?uri=spotify%3Aepisode%3A512ojhOuo1ktJprKbVcKyQ&device_id=d1");
    expect(outputs[1]).toMatchObject({
      status: "added_to_queue",
      uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      items: [{ type: "episode", show: "Systems Podcast" }],
    });

    await expect(handlers.queueAddCommand(args(["spotify:album:4aawyAB9vmqN3uQ7FjRGTy"]))).rejects.toThrow(
      /only supports track and episode/,
    );
  });

  test("devices, queue, and recent validate and output normalized shapes", async () => {
    const { outputs, handlers } = setup();
    await handlers.devicesCommand(args());
    await handlers.queueCommand(args());
    await handlers.recentCommand(args([], { limit: "5", after: "1000" }));

    expect(outputs[0]).toMatchObject({ devices: [{ id: "dev_macbook" }, { id: "dev_phone" }] });
    expect(outputs[1]).toMatchObject({ currently_playing: { type: "track" } });
    expect(outputs[2]).toMatchObject({ items: [{ played_at: "2026-01-05T08:45:00.000Z" }] });

    await expect(handlers.recentCommand(args([], { after: "1000", before: "2000" }))).rejects.toThrow(
      /Cannot specify both/,
    );
    await expect(handlers.recentCommand(args([], { limit: "51" }))).rejects.toThrow(/between 1 and 50/);
  });

  test("reuses warm Metadata Cache on playback enrichment and skips cache I/O with --no-cache (CA-5, CA-6)", async () => {
    const { api, store, handlers } = setup();
    await handlers.playCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(api.callCount()).toBe(2); // startPlayback + lookupItemSummary
    expect(store.cacheWriteCount()).toBe(1);

    await handlers.queueAddCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(api.callCount()).toBe(3); // addToQueue only (0 lookup)

    const readsBefore = store.cacheReadCount();
    const writesBefore = store.cacheWriteCount();
    await handlers.queueAddCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"], {}, true));
    expect(api.callCount()).toBe(5); // addToQueue + live lookup
    expect(store.cacheReadCount()).toBe(readsBefore);
    expect(store.cacheWriteCount()).toBe(writesBefore);
  });

  test("rejects unsupported flags and extra positional arguments across playback commands (D13)", async () => {
    const { handlers } = setup();
    await expect(handlers.playerStateCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(handlers.playerStateCommand(args(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(handlers.nowCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(handlers.playCommand(args(["a", "b"]))).rejects.toThrow(/Unexpected argument: b/);
    await expect(
      handlers.playCommand(args(["unexpected-extra"], { uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" })),
    ).rejects.toThrow(/Unexpected argument: unexpected-extra/);
    await expect(handlers.playCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(handlers.pauseCommand(args(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(handlers.pauseCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(handlers.seekCommand(args(["1000", "extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(handlers.transferCommand(args(["dev1"], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
    await expect(handlers.queueAddCommand(args(["t1", "extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(handlers.recentCommand(args(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(handlers.recentCommand(args([], { bogus: "1" }))).rejects.toThrow(/Unknown argument: --bogus/);
  });
});
