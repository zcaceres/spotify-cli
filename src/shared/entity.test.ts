import { describe, expect, it } from "bun:test";
import { parseEntityReference } from "./entity.ts";

describe("parseEntityReference (D7, D10, I3)", () => {
  it("parses canonical spotify URIs for all entity types", () => {
    expect(parseEntityReference("spotify:track:4cOdK2wGLETKBW3PvgPWqT")).toEqual({
      ok: true,
      value: {
        kind: "uri",
        type: "track",
        id: "4cOdK2wGLETKBW3PvgPWqT",
        uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
      },
    });
    expect(parseEntityReference("spotify:episode:512ojhOuo1ktJprKbVcKyQ")).toEqual({
      ok: true,
      value: {
        kind: "uri",
        type: "episode",
        id: "512ojhOuo1ktJprKbVcKyQ",
        uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      },
    });
  });

  it("normalizes legacy spotify:user:<user>:playlist:<id> URIs", () => {
    expect(parseEntityReference("spotify:user:spotify:playlist:37i9dQZF1DXcBWIGoYBM5M")).toEqual({
      ok: true,
      value: {
        kind: "uri",
        type: "playlist",
        id: "37i9dQZF1DXcBWIGoYBM5M",
        uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
      },
    });
  });

  it("parses open.spotify.com share URLs including intl prefix and query params", () => {
    expect(parseEntityReference("https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy?si=abc123")).toEqual({
      ok: true,
      value: {
        kind: "uri",
        type: "album",
        id: "4aawyAB9vmqN3uQ7FjRGTy",
        uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
      },
    });
    expect(parseEntityReference("https://open.spotify.com/intl-de/episode/512ojhOuo1ktJprKbVcKyQ/")).toEqual({
      ok: true,
      value: {
        kind: "uri",
        type: "episode",
        id: "512ojhOuo1ktJprKbVcKyQ",
        uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      },
    });
  });

  it("recognizes 22-character base-62 bare IDs and falls back to search query", () => {
    expect(parseEntityReference("4cOdK2wGLETKBW3PvgPWqT")).toEqual({
      ok: true,
      value: { kind: "id", id: "4cOdK2wGLETKBW3PvgPWqT" },
    });
    expect(parseEntityReference("  Never Gonna Give You Up  ")).toEqual({
      ok: true,
      value: { kind: "query", query: "Never Gonna Give You Up" },
    });
  });

  it("rejects empty inputs, malformed spotify URIs, and malformed open.spotify.com URLs", () => {
    expect(parseEntityReference("   ")).toEqual({ ok: false, error: "Input cannot be empty" });
    expect(parseEntityReference("spotify:track:")).toEqual({
      ok: false,
      error: "Malformed Spotify URI: spotify:track:",
    });
    expect(parseEntityReference("spotify:unknown:abc123")).toEqual({
      ok: false,
      error: "Malformed Spotify URI: spotify:unknown:abc123",
    });
    expect(parseEntityReference("https://open.spotify.com/unknown/123")).toEqual({
      ok: false,
      error: "Malformed Spotify URL: https://open.spotify.com/unknown/123",
    });
    expect(parseEntityReference("https://open.spotify.com/track/")).toEqual({
      ok: false,
      error: "Malformed Spotify URL: https://open.spotify.com/track/",
    });
  });
});
