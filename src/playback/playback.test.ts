import { describe, expect, it } from "bun:test";
import {
  formatCurrentlyPlaying,
  formatDevices,
  formatPlaybackError,
  formatPlaybackState,
  formatPlayHistory,
  formatQueue,
} from "./format.ts";
import type { CurrentlyPlaying, Device, PlaybackState, PlayHistory, Queue } from "./nouns.ts";
import {
  parseCurrentlyPlaying,
  parseDevices,
  parsePlaybackState,
  parsePlayHistory,
  parseQueue,
  validateRecentQuery,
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
