import { describe, expect, it } from "bun:test";
import {
  formatCurrentlyPlaying,
  formatDevices,
  formatPlaybackError,
  formatPlaybackState,
  formatPlayHistory,
  formatPlayResult,
  formatQueue,
  formatQueueAddResult,
  formatTransportResult,
} from "./format.ts";
import type { CurrentlyPlaying, Device, PlaybackState, PlayHistory, Queue } from "./nouns.ts";
import {
  buildPlayRequest,
  classifyPlaybackError,
  parseCurrentlyPlaying,
  parseDevices,
  parsePlaybackState,
  parsePlayHistory,
  parseQueue,
  validatePlayInput,
  validateQueueAddInput,
  validateRecentQuery,
  validateRepeat,
  validateSeek,
  validateShuffle,
  validateTransfer,
  validateVolume,
} from "./verbs.ts";

const rawTrack = {
  type: "track",
  id: "4cOdK2wGLETKBW3PvgPWqT",
  uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
  name: "Never Gonna Give You Up",
  artists: [{ name: "Rick Astley" }],
  album: { name: "Whenever You Need Somebody" },
  duration_ms: 213573,
};

const rawEpisode = {
  type: "episode",
  id: "512ojhOuo1ktJprKbVcKyQ",
  uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
  name: "Episode 1: Distributed Systems",
  show: { name: "Systems Podcast" },
  duration_ms: 1800000,
};

const rawDevice = {
  id: "dev_macbook",
  name: "MacBook Pro",
  type: "Computer",
  is_active: true,
  is_restricted: false,
  volume_percent: 75,
};

describe("validateRecentQuery (PB-4, D13, D30, I7)", () => {
  it("accepts empty options", () => {
    expect(validateRecentQuery({})).toEqual({ ok: true, value: {} });
  });

  it("accepts valid limit (1..50) and non-negative cursor", () => {
    expect(validateRecentQuery({ limit: "1", after: "0" })).toEqual({
      ok: true,
      value: { limit: 1, after: 0 },
    });
    expect(validateRecentQuery({ limit: "50", before: "1767600000000" })).toEqual({
      ok: true,
      value: { limit: 50, before: 1767600000000 },
    });
  });

  it("rejects out-of-range, float, or trailing-garbage --limit", () => {
    for (const bad of ["0", "51", "-1", "3.14", "5abc", ""]) {
      expect(validateRecentQuery({ limit: bad })).toEqual({
        ok: false,
        error: {
          exitCode: 1,
          code: "INVALID_ARGUMENT",
          message: "--limit must be an integer between 1 and 50",
        },
      });
    }
  });

  it("rejects negative or malformed --after and --before", () => {
    expect(validateRecentQuery({ after: "-1" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--after must be a non-negative integer",
      },
    });
    expect(validateRecentQuery({ before: "12.5" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--before must be a non-negative integer",
      },
    });
  });

  it("rejects specifying both --after and --before", () => {
    expect(validateRecentQuery({ after: "1000", before: "2000" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Cannot specify both --after and --before",
      },
    });
  });
});

describe("parsePlaybackState (PB-1, PB-12, D2, D5, D28, I2)", () => {
  it("maps undefined (HTTP 204) to not_playing", () => {
    expect(parsePlaybackState(undefined)).toEqual({
      ok: true,
      value: { status: "not_playing" },
    });
  });

  it("parses active playing and paused tracks", () => {
    const playing = parsePlaybackState({
      device: rawDevice,
      repeat_state: "off",
      shuffle_state: false,
      progress_ms: 42000,
      is_playing: true,
      currently_playing_type: "track",
      item: rawTrack,
    });
    expect(playing.ok).toBe(true);
    if (!playing.ok) return;
    expect(playing.value.status).toBe("playing");

    const paused = parsePlaybackState({
      device: rawDevice,
      repeat_state: "context",
      shuffle_state: true,
      progress_ms: 42000,
      is_playing: false,
      currently_playing_type: "track",
      item: rawTrack,
    });
    expect(paused.ok).toBe(true);
    if (!paused.ok) return;
    expect(paused.value.status).toBe("paused");
  });

  it("parses podcast episode and ad states cleanly", () => {
    const ep = parsePlaybackState({
      device: rawDevice,
      repeat_state: "off",
      shuffle_state: false,
      progress_ms: 120000,
      is_playing: true,
      currently_playing_type: "episode",
      item: rawEpisode,
    });
    expect(ep.ok).toBe(true);
    if (!ep.ok || ep.value.status === "not_playing") return;
    expect(ep.value.item).toEqual({
      type: "episode",
      id: "512ojhOuo1ktJprKbVcKyQ",
      uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      name: "Episode 1: Distributed Systems",
      show: "Systems Podcast",
      duration_ms: 1800000,
    });

    const ad = parsePlaybackState({
      device: rawDevice,
      repeat_state: "off",
      shuffle_state: false,
      progress_ms: 5000,
      is_playing: true,
      currently_playing_type: "ad",
      item: null,
    });
    expect(ad.ok).toBe(true);
    if (!ad.ok || ad.value.status === "not_playing") return;
    expect(ad.value.currently_playing_type).toBe("ad");
    expect(ad.value.item).toBeNull();
  });

  it("rejects malformed playback state payloads with API_ERROR", () => {
    expect(parsePlaybackState({ broken: true })).toEqual({
      ok: false,
      error: {
        exitCode: 3,
        code: "API_ERROR",
        message: "Invalid playback state response from Spotify",
      },
    });
  });
});

describe("parseCurrentlyPlaying (PB-1, PB-12)", () => {
  it("maps undefined (HTTP 204) to not_playing", () => {
    expect(parseCurrentlyPlaying(undefined)).toEqual({
      ok: true,
      value: { status: "not_playing" },
    });
  });

  it("parses ad playback and rejects malformed payloads", () => {
    const ad = parseCurrentlyPlaying({
      is_playing: true,
      currently_playing_type: "ad",
      progress_ms: 5000,
      item: null,
    });
    expect(ad).toEqual({
      ok: true,
      value: {
        status: "playing",
        is_playing: true,
        currently_playing_type: "ad",
        progress_ms: 5000,
        item: null,
      },
    });

    expect(parseCurrentlyPlaying({ nope: 1 })).toEqual({
      ok: false,
      error: {
        exitCode: 3,
        code: "API_ERROR",
        message: "Invalid currently playing response from Spotify",
      },
    });
  });
});

describe("parseDevices, parseQueue, parsePlayHistory (PB-2, PB-3, PB-4)", () => {
  it("parses devices including null volume and restricted flag", () => {
    const res = parseDevices({
      devices: [
        rawDevice,
        {
          id: "dev_phone",
          name: "iPhone",
          type: "Smartphone",
          is_active: false,
          is_restricted: true,
          volume_percent: null,
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toHaveLength(2);
    expect(res.value[1]?.volume_percent).toBeNull();
    expect(res.value[1]?.is_restricted).toBe(true);
  });

  it("parses mixed track and episode queue", () => {
    const res = parseQueue({
      currently_playing: rawTrack,
      queue: [rawTrack, rawEpisode],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.queue.map((i) => i.type)).toEqual(["track", "episode"]);
  });

  it("parses play history preserving played_at", () => {
    const res = parsePlayHistory({
      items: [{ played_at: "2026-01-05T08:45:00.000Z", track: rawTrack }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.items[0]?.played_at).toBe("2026-01-05T08:45:00.000Z");
  });
});

describe("formatters JSON/--text parity (D1, D28, I1)", () => {
  const device: Device = {
    id: "dev_macbook",
    name: "MacBook Pro",
    type: "Computer",
    is_active: true,
    is_restricted: false,
    volume_percent: 75,
  };

  it("formats active track playback state in JSON and --text", () => {
    const state: PlaybackState = {
      status: "playing",
      is_playing: true,
      currently_playing_type: "track",
      progress_ms: 42000,
      item: {
        type: "track",
        id: "4cOdK2wGLETKBW3PvgPWqT",
        uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
        name: "Never Gonna Give You Up",
        artists: ["Rick Astley"],
        album: "Whenever You Need Somebody",
        duration_ms: 213573,
      },
      device,
      shuffle_state: false,
      repeat_state: "off",
    };

    expect(formatPlaybackState(state, "text")).toEqual([
      "Playing: Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody)",
      "Progress: 42000 / 213573 ms",
      "Device: MacBook Pro (Computer, id=dev_macbook, volume=75%, active)",
      "Shuffle: off | Repeat: off",
    ]);
    expect(JSON.parse(formatPlaybackState(state, "json")[0] ?? "")).toEqual(state);
  });

  it("renders context and null progress_ms faithfully in --text mode (PB-1, I1)", () => {
    const context = { type: "playlist", uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M" } as const;
    const withContext: PlaybackState = {
      status: "playing",
      is_playing: true,
      currently_playing_type: "track",
      progress_ms: null,
      item: {
        type: "track",
        id: "4cOdK2wGLETKBW3PvgPWqT",
        uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
        name: "Never Gonna Give You Up",
        artists: ["Rick Astley"],
        album: "Whenever You Need Somebody",
        duration_ms: 213573,
      },
      device,
      shuffle_state: false,
      repeat_state: "off",
      context,
    };

    expect(formatPlaybackState(withContext, "text")).toEqual([
      "Playing: Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody)",
      "Progress: n/a / 213573 ms",
      "Context: playlist (spotify:playlist:37i9dQZF1DXcBWIGoYBM5M)",
      "Device: MacBook Pro (Computer, id=dev_macbook, volume=75%, active)",
      "Shuffle: off | Repeat: off",
    ]);

    const currentWithContext: CurrentlyPlaying = {
      status: "playing",
      is_playing: true,
      currently_playing_type: "track",
      progress_ms: null,
      item: withContext.item,
      context,
    };
    expect(formatCurrentlyPlaying(currentWithContext, "text")).toEqual([
      "Playing: Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody)",
      "Progress: n/a / 213573 ms",
      "Context: playlist (spotify:playlist:37i9dQZF1DXcBWIGoYBM5M)",
    ]);
  });

  it("formats idle, ad, devices, queue, history, and errors cleanly", () => {
    const idle: CurrentlyPlaying = { status: "not_playing" };
    expect(formatCurrentlyPlaying(idle, "text")).toEqual(["Not playing"]);

    const emptyQueue: Queue = { currently_playing: null, queue: [] };
    expect(formatQueue(emptyQueue, "text")).toEqual(["Queue is empty"]);

    const emptyHistory: PlayHistory = { items: [] };
    expect(formatPlayHistory(emptyHistory, "text")).toEqual(["No recent tracks"]);

    expect(formatDevices([], "text")).toEqual(["No devices"]);
    expect(formatPlaybackError({ exitCode: 1, code: "INVALID_ARGUMENT", message: "bad" })).toBe(
      "[1/INVALID_ARGUMENT] bad",
    );
  });
});

describe("transport & transfer validation (PB-8, PB-9, PB-10, D13, D30, I7)", () => {
  it("validates seek position strictly", () => {
    expect(validateSeek("0")).toEqual({ ok: true, value: { positionMs: 0 } });
    expect(validateSeek("30000", "dev_1")).toEqual({
      ok: true,
      value: { positionMs: 30000, deviceId: "dev_1" },
    });
    expect(validateSeek(undefined)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify seek <ms>" },
    });
    for (const bad of ["-1", "3.14", "100ms"]) {
      expect(validateSeek(bad)).toEqual({
        ok: false,
        error: {
          exitCode: 1,
          code: "INVALID_ARGUMENT",
          message: "Seek position must be a non-negative integer",
        },
      });
    }
  });

  it("validates volume 0..100 strictly", () => {
    expect(validateVolume("0")).toEqual({ ok: true, value: { volumePercent: 0 } });
    expect(validateVolume("100", "dev_1")).toEqual({
      ok: true,
      value: { volumePercent: 100, deviceId: "dev_1" },
    });
    expect(validateVolume(undefined)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify volume <0-100>" },
    });
    for (const bad of ["-1", "101", "50.5", "50%"]) {
      expect(validateVolume(bad)).toEqual({
        ok: false,
        error: {
          exitCode: 1,
          code: "INVALID_ARGUMENT",
          message: "Volume must be an integer between 0 and 100",
        },
      });
    }
  });

  it("validates shuffle and repeat enums", () => {
    expect(validateShuffle("on")).toEqual({ ok: true, value: { state: true } });
    expect(validateShuffle("off", "dev_1")).toEqual({ ok: true, value: { state: false, deviceId: "dev_1" } });
    expect(validateShuffle("maybe")).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify shuffle <on|off>" },
    });

    expect(validateRepeat("off")).toEqual({ ok: true, value: { state: "off" } });
    expect(validateRepeat("track")).toEqual({ ok: true, value: { state: "track" } });
    expect(validateRepeat("context", "dev_1")).toEqual({
      ok: true,
      value: { state: "context", deviceId: "dev_1" },
    });
    expect(validateRepeat("all")).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify repeat <off|track|context>" },
    });
  });

  it("validates transfer device_id and --play=true|false", () => {
    expect(validateTransfer("dev_phone")).toEqual({ ok: true, value: { deviceId: "dev_phone" } });
    expect(validateTransfer("dev_phone", "")).toEqual({
      ok: true,
      value: { deviceId: "dev_phone", play: true },
    });
    expect(validateTransfer("dev_phone", "true")).toEqual({
      ok: true,
      value: { deviceId: "dev_phone", play: true },
    });
    expect(validateTransfer("dev_phone", "false")).toEqual({
      ok: true,
      value: { deviceId: "dev_phone", play: false },
    });
    expect(validateTransfer(undefined)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify transfer <device_id>" },
    });
    expect(validateTransfer("dev_phone", "bogus")).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Invalid value for --play: bogus" },
    });
  });
});

describe("classifyPlaybackError (PB-12, D29)", () => {
  it("maps NO_ACTIVE_DEVICE (404) and PREMIUM_REQUIRED (403) to dedicated ErrorCodes", () => {
    expect(
      classifyPlaybackError(
        404,
        {
          error: { status: 404, message: "Player command failed: No active device found", reason: "NO_ACTIVE_DEVICE" },
        },
        "/me/player/pause",
      ),
    ).toEqual({
      exitCode: 3,
      code: "NO_ACTIVE_DEVICE",
      message: "Player command failed: No active device found",
    });

    expect(
      classifyPlaybackError(
        403,
        { error: { status: 403, message: "Player command failed: Premium required", reason: "PREMIUM_REQUIRED" } },
        "/me/player/volume",
      ),
    ).toEqual({
      exitCode: 3,
      code: "PREMIUM_REQUIRED",
      message: "Player command failed: Premium required",
    });
  });

  it("preserves NOT_FOUND, FORBIDDEN, and API_ERROR for other statuses/reasons", () => {
    expect(classifyPlaybackError(404, { error: { message: "Resource not found" } }, "/me/player")).toEqual({
      exitCode: 3,
      code: "NOT_FOUND",
      message: "Resource not found",
    });
    expect(
      classifyPlaybackError(
        403,
        { error: { message: "Device is restricted", reason: "RESTRICTED" } },
        "/me/player/next",
      ),
    ).toEqual({
      exitCode: 3,
      code: "FORBIDDEN",
      message: "Device is restricted",
    });
    expect(classifyPlaybackError(500, null, "/me/player/pause")).toEqual({
      exitCode: 3,
      code: "API_ERROR",
      message: "Spotify API error 500: /me/player/pause",
    });
  });
});

describe("formatTransportResult (PB-8, PB-9, D1, I1)", () => {
  it("formats transport and transfer results with full JSON/--text parity", () => {
    expect(formatTransportResult({ status: "paused", device_id: "dev_macbook" }, "text")).toEqual([
      "Paused (device=dev_macbook)",
    ]);
    expect(formatTransportResult({ status: "seeked", position_ms: 0, device_id: "dev_macbook" }, "text")).toEqual([
      "Seeked to 0ms (device=dev_macbook)",
    ]);
    expect(formatTransportResult({ status: "transferred", device_id: "dev_phone", play: false }, "text")).toEqual([
      "Transferred playback to dev_phone (play=false)",
    ]);
    expect(
      JSON.parse(formatTransportResult({ status: "transferred", device_id: "dev_phone", play: true }, "json")[0] ?? ""),
    ).toEqual({ status: "transferred", device_id: "dev_phone", play: true });
  });
});

describe("validatePlayInput & buildPlayRequest (PB-5, PB-6, PB-7, D25, D30)", () => {
  it("validates bare resume and rejects --offset or --type on resume", () => {
    expect(validatePlayInput({ deviceId: "dev_1", position: "15000" })).toEqual({
      ok: true,
      value: { kind: "resume", deviceId: "dev_1", positionMs: 15000 },
    });
    expect(validatePlayInput({ offset: "2" })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--offset requires a target URI or --context" },
    });
    expect(validatePlayInput({ type: "album" })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--type requires a target to play" },
    });
  });

  it("rejects combining target with --context, malformed URIs, invalid --type, and negative ints", () => {
    expect(
      validatePlayInput({
        uriOrTarget: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
        context: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
      }),
    ).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Cannot specify both a target URI and --context" },
    });
    expect(validatePlayInput({ uriOrTarget: "test", type: "podcast" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Invalid --type: podcast. Must be one of: track, album, artist, playlist, show, episode",
      },
    });
    expect(validatePlayInput({ uriOrTarget: "spotify:audiobook:12345" })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Cannot play audiobook URI directly" },
    });
    expect(validatePlayInput({ context: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--context requires an album, playlist, artist, or show URI",
      },
    });
    expect(validatePlayInput({ context: "Global Warming" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "--context with a bare ID or query requires --type album, playlist, artist, or show",
      },
    });
  });

  it("routes track/episode to uris and album/playlist/artist/show to contextUri", () => {
    const trackValid = validatePlayInput({ uriOrTarget: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" });
    expect(trackValid.ok).toBe(true);
    if (!trackValid.ok || trackValid.value.kind !== "target") return;
    expect(buildPlayRequest(trackValid.value, { uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT", type: "track" })).toEqual({
      uris: ["spotify:track:4cOdK2wGLETKBW3PvgPWqT"],
    });

    const albumValid = validatePlayInput({ uriOrTarget: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy", offset: "1" });
    expect(albumValid.ok).toBe(true);
    if (!albumValid.ok || albumValid.value.kind !== "target") return;
    expect(buildPlayRequest(albumValid.value, { uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy", type: "album" })).toEqual({
      contextUri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
      offset: { position: 1 },
    });
  });
});

describe("validateQueueAddInput (PB-11, D26, I3)", () => {
  it("accepts tracks and episodes and rejects containers/invalid types", () => {
    expect(validateQueueAddInput({ input: "spotify:episode:512ojhOuo1ktJprKbVcKyQ" }).ok).toBe(true);
    expect(validateQueueAddInput({ input: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "queue add only supports track and episode URIs, got album",
      },
    });
    expect(validateQueueAddInput({ input: "song", type: "album" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Invalid --type for queue add: album. Must be track or episode",
      },
    });
  });
});

describe("formatPlayResult & formatQueueAddResult (PB-5, PB-6, PB-11, D27, I1)", () => {
  it("formats play and queue-add with items, searched, and fallback", () => {
    expect(formatPlayResult({ status: "playing" }, "text")).toEqual(["Playing"]);
    expect(
      formatPlayResult(
        {
          status: "playing",
          uri: "spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
          items: [{ type: "show", id: "4rOoJ6Egrf8K2IrywzwOMk", name: "Systems Podcast", publisher: "Systems Media" }],
          searched: [
            {
              query: "Systems Podcast",
              match: {
                type: "show",
                id: "4rOoJ6Egrf8K2IrywzwOMk",
                name: "Systems Podcast",
                publisher: "Systems Media",
              },
            },
          ],
        },
        "text",
      ),
    ).toEqual([
      "Playing: Systems Podcast - Systems Media (spotify:show:4rOoJ6Egrf8K2IrywzwOMk)",
      'Searched: "Systems Podcast" -> Systems Podcast - Systems Media',
    ]);
    expect(
      formatQueueAddResult(
        {
          status: "added_to_queue",
          uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
          items: [
            {
              type: "episode",
              id: "512ojhOuo1ktJprKbVcKyQ",
              name: "Episode 1: Distributed Systems",
              show: "Systems Podcast",
            },
          ],
        },
        "text",
      ),
    ).toEqual([
      "Added to queue: [episode] Episode 1: Distributed Systems - Systems Podcast (spotify:episode:512ojhOuo1ktJprKbVcKyQ)",
    ]);
    expect(formatQueueAddResult({ status: "added_to_queue", uri: "spotify:track:123" }, "text")).toEqual([
      "Added to queue: spotify:track:123",
    ]);
  });
});
