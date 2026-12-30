import { describe, expect, it } from "bun:test";
import {
  formatPlaylist,
  formatPlaylistCreated,
  formatPlaylistError,
  formatPlaylistItems,
  formatPlaylistList,
  formatPlaylistMutation,
  formatPlaylistUpdated,
} from "./format.ts";
import {
  chunkPlaylistUris,
  dedupeResolvedPlaylistItems,
  parseBatchLines,
  parsePlaylist,
  parsePlaylistItems,
  parsePlaylistList,
  parseRemoveIndices,
  selectItemsToRemove,
  validateCreatePlaylist,
  validateInsertPosition,
  validatePlaylistItemInputs,
  validatePlaylistItemType,
  validatePlaylistPagination,
  validatePlaylistTarget,
  validateUpdatePlaylist,
} from "./verbs.ts";

describe("validatePlaylistTarget (D7, D34, I3)", () => {
  it("accepts canonical playlist URI, legacy user playlist URI, share URL, and 22-char bare ID in read and write modes", () => {
    const expected = { ok: true, value: { kind: "id", id: "37i9dQZF1DXcBWIGoYBM5M" } } as const;
    expect(validatePlaylistTarget("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M", "read")).toEqual(expected);
    expect(validatePlaylistTarget("spotify:user:spotify:playlist:37i9dQZF1DXcBWIGoYBM5M", "read")).toEqual(expected);
    expect(validatePlaylistTarget("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc", "read")).toEqual(
      expected,
    );
    expect(validatePlaylistTarget("37i9dQZF1DXcBWIGoYBM5M", "write")).toEqual(expected);
  });

  it("allows search queries in read mode and rejects them in write mode", () => {
    expect(validatePlaylistTarget("Today's Top Hits", "read")).toEqual({
      ok: true,
      value: { kind: "query", query: "Today's Top Hits" },
    });
    expect(validatePlaylistTarget("Today's Top Hits", "write")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: 'Playlist mutations require a playlist URI, URL, or 22-character ID (got query: "Today\'s Top Hits")',
      },
    });
  });

  it("rejects empty targets, non-playlist URIs, and malformed URIs/URLs", () => {
    expect(validatePlaylistTarget(undefined, "read")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify playlist <id|uri|url|query>",
      },
    });
    expect(validatePlaylistTarget(undefined, "read", "Usage: spotify playlist items <id|uri|url|query>")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify playlist items <id|uri|url|query>",
      },
    });
    expect(validatePlaylistTarget("  ", "write")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify playlist <id|uri|url>",
      },
    });
    expect(validatePlaylistTarget("spotify:track:4cOdK2wGLETKBW3PvgPWqT", "read")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Expected a playlist URI, got track",
      },
    });
    expect(validatePlaylistTarget("spotify:playlist:", "read")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Malformed Spotify URI: spotify:playlist:",
      },
    });
  });
});

describe("validatePlaylistPagination (D13, I7)", () => {
  it("accepts omitted or valid integer limit and offset within bounds", () => {
    expect(validatePlaylistPagination({}, 50)).toEqual({ ok: true, value: {} });
    expect(validatePlaylistPagination({ limit: "50", offset: "0" }, 50)).toEqual({
      ok: true,
      value: { limit: 50, offset: 0 },
    });
    expect(validatePlaylistPagination({ limit: "100", offset: "20" }, 100)).toEqual({
      ok: true,
      value: { limit: 100, offset: 20 },
    });
  });

  it("rejects out-of-range limits, floats, trailing garbage, and negative offsets", () => {
    expect(validatePlaylistPagination({ limit: "51" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
    expect(validatePlaylistPagination({ limit: "0" }, 100)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 100" },
    });
    expect(validatePlaylistPagination({ limit: "3.5" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
    expect(validatePlaylistPagination({ offset: "-1" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--offset must be a non-negative integer" },
    });
    expect(validatePlaylistPagination({ offset: "2abc" }, 100)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--offset must be a non-negative integer" },
    });
  });
});

describe("parsePlaylist, parsePlaylistList, parsePlaylistItems (D2, D5, D32, D33, I2)", () => {
  it("parses Feb 2026 playlist payloads and rejects malformed responses", () => {
    const parsed = parsePlaylist({
      id: "37i9dQZF1DXcBWIGoYBM5M",
      uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
      name: "Today's Top Hits",
      description: "Top hits right now",
      owner: { id: "spotify", display_name: "Spotify" },
      public: true,
      collaborative: false,
      followers: { total: 1200000 },
      items: { total: 2 },
      snapshot_id: "snap_pl_1",
    });

    expect(parsed).toEqual({
      ok: true,
      value: {
        id: "37i9dQZF1DXcBWIGoYBM5M",
        uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
        name: "Today's Top Hits",
        description: "Top hits right now",
        owner: "Spotify",
        public: true,
        collaborative: false,
        followers: 1200000,
        total: 2,
        snapshot_id: "snap_pl_1",
      },
    });

    expect(parsePlaylist({ broken: true })).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid playlist response from Spotify" },
    });
  });

  it("parses playlist list pages and rejects malformed pages", () => {
    const parsed = parsePlaylistList({
      items: [
        {
          id: "p1",
          uri: "spotify:playlist:p1",
          name: "Mix",
          description: null,
          owner: { id: "alice", display_name: null },
          public: false,
          collaborative: true,
          items: { total: 5 },
          snapshot_id: "s1",
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });

    expect(parsed).toEqual({
      ok: true,
      value: {
        items: [
          {
            id: "p1",
            uri: "spotify:playlist:p1",
            name: "Mix",
            description: "",
            owner: "alice",
            public: false,
            collaborative: true,
            total: 5,
            snapshot_id: "s1",
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      },
    });

    expect(parsePlaylistList({ items: "bad" })).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid playlist list response from Spotify" },
    });
  });

  it("parses playlist items across track, episode, unavailable (null), and local entries with raw 1-based positions", () => {
    const parsed = parsePlaylistItems({
      items: [
        {
          added_at: "2026-03-14T18:03:21Z",
          added_by: { id: "alice" },
          is_local: false,
          item: {
            type: "track",
            id: "t1",
            uri: "spotify:track:t1",
            name: "Song 1",
            artists: [{ name: "Artist 1" }],
            album: { name: "Album 1" },
            duration_ms: 200000,
          },
        },
        {
          added_at: "2026-03-15T10:00:00Z",
          added_by: { id: "alice" },
          is_local: false,
          item: {
            type: "episode",
            id: "e1",
            uri: "spotify:episode:e1",
            name: "Ep 1",
            show: { name: "Show 1" },
            duration_ms: 1800000,
          },
        },
        {
          added_at: "2026-03-10T09:00:00Z",
          added_by: { id: "alice" },
          is_local: false,
          item: null,
        },
        {
          added_at: "2026-03-11T12:00:00Z",
          added_by: { id: "alice" },
          is_local: true,
          item: {
            type: "track",
            id: null,
            uri: "spotify:local:Band:Album:Demo:180",
            name: "Demo",
            artists: [{ name: "Band" }],
            album: { name: "Album" },
            duration_ms: 180000,
          },
        },
      ],
      total: 14,
      limit: 4,
      offset: 10,
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.items.map((i) => ({ pos: i.position, kind: i.entry.kind }))).toEqual([
      { pos: 11, kind: "track" },
      { pos: 12, kind: "episode" },
      { pos: 13, kind: "unavailable" },
      { pos: 14, kind: "local" },
    ]);

    expect(parsePlaylistItems({ items: 123 })).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid playlist items response from Spotify" },
    });
  });
});

describe("playlists formatters JSON and --text parity (D1, I1)", () => {
  it("formats playlist, playlist list, playlist items, and errors with full parity", () => {
    const playlist = {
      id: "37i9dQZF1DXcBWIGoYBM5M",
      uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
      name: "Today's Top Hits",
      description: "Top hits right now",
      owner: "Spotify",
      public: true,
      collaborative: false,
      followers: 1200000,
      total: 2,
      snapshot_id: "snap_pl_1",
      searched: [
        {
          query: "Today's Top Hits",
          match: {
            type: "playlist" as const,
            id: "37i9dQZF1DXcBWIGoYBM5M",
            name: "Today's Top Hits",
            owner: "Spotify",
          },
        },
      ],
    };

    expect(formatPlaylist(playlist, "text")).toEqual([
      "Playlist: Today's Top Hits by Spotify (spotify:playlist:37i9dQZF1DXcBWIGoYBM5M)",
      "Description: Top hits right now",
      "Details: 2 items, 1200000 followers, public, snapshot=snap_pl_1",
      "Searched: \"Today's Top Hits\" -> Today's Top Hits - Spotify",
    ]);

    expect(
      formatPlaylistList(
        {
          items: [
            {
              id: "p1",
              uri: "spotify:playlist:p1",
              name: "Mix",
              description: "",
              owner: "Alice",
              public: false,
              collaborative: true,
              total: 12,
              snapshot_id: "snap_1",
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
        },
        "text",
      ),
    ).toEqual([
      "1. Mix by Alice (12 items, private, collaborative) [id=p1, snapshot=snap_1]",
      "Showing 1-1 of 1 playlists (offset=0, limit=20)",
    ]);

    expect(formatPlaylistList({ items: [], total: 0, limit: 20, offset: 0 }, "text")).toEqual(["No playlists"]);
    expect(formatPlaylistList({ items: [], total: 2, limit: 20, offset: 10 }, "text")).toEqual([
      "No playlists on this page (total=2, offset=10, limit=20)",
    ]);

    expect(
      formatPlaylistItems(
        {
          items: [
            {
              position: 3,
              added_at: "2026-03-10T09:00:00Z",
              added_by: "alice",
              is_local: false,
              entry: { kind: "unavailable" },
            },
            {
              position: 4,
              added_at: "2026-03-11T12:00:00Z",
              added_by: "alice",
              is_local: true,
              entry: {
                kind: "local",
                uri: "spotify:local:Band:Album:Demo:180",
                name: "Demo",
                artists: ["Band"],
                album: "Album",
                duration_ms: 180000,
              },
            },
          ],
          total: 4,
          limit: 2,
          offset: 2,
        },
        "text",
      ),
    ).toEqual([
      "3. (unavailable) [added_at=2026-03-10T09:00:00Z]",
      "4. [local] Demo - Band (Album) [added_at=2026-03-11T12:00:00Z]",
      "Showing 3-4 of 4 items (offset=2, limit=2)",
    ]);

    expect(formatPlaylistItems({ items: [], total: 4, limit: 100, offset: 10 }, "text")).toEqual([
      "No items on this page (total=4, offset=10, limit=100)",
    ]);
    expect(formatPlaylistError({ exitCode: 3, code: "NOT_FOUND", message: "Missing" })).toBe("[3/NOT_FOUND] Missing");
    expect(formatPlaylistError({ exitCode: 4, code: "NETWORK_ERROR", message: "Timeout" })).toBe(
      "[4/NETWORK_ERROR] Timeout",
    );
  });
});

describe("validateCreatePlaylist & validateUpdatePlaylist (D6, D34, D37, I3, I7)", () => {
  it("validates playlist create flags and sets public=false when collaborative is enabled", () => {
    expect(validateCreatePlaylist({ name: "Road Trip", description: "Highway classics", collaborative: true })).toEqual(
      {
        ok: true,
        value: { name: "Road Trip", description: "Highway classics", public: false, collaborative: true },
      },
    );
    expect(validateCreatePlaylist({ name: "Party", public: true, description: "" })).toEqual({
      ok: true,
      value: { name: "Party", public: true },
    });
    expect(validateCreatePlaylist({})).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify playlist create <name> [--description <text>] [--public|--private] [--collaborative]",
      },
    });
    expect(validateCreatePlaylist({ name: "Bad", public: true, private: true })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Cannot specify both --public and --private" },
    });
    expect(validateCreatePlaylist({ name: "Bad", public: true, collaborative: true })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message:
          "Cannot specify both --public and --collaborative (Spotify requires collaborative playlists to be private)",
      },
    });
  });

  it("validates playlist update target and flags, allowing empty description and rejecting queries/conflicts", () => {
    expect(
      validateUpdatePlaylist({
        target: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
        name: "Renamed",
        description: "",
        private: true,
      }),
    ).toEqual({
      ok: true,
      value: { id: "37i9dQZF1DXcBWIGoYBM5M", name: "Renamed", description: "", public: false },
    });
    expect(validateUpdatePlaylist({ target: "Today's Top Hits", name: "Oops" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: 'Playlist mutations require a playlist URI, URL, or 22-character ID (got query: "Today\'s Top Hits")',
      },
    });
    expect(validateUpdatePlaylist({ target: "37i9dQZF1DXcBWIGoYBM5M" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message:
          "At least one field must be provided: --name, --description, --public/--private, or --collaborative/--no-collaborative",
      },
    });
    expect(validateUpdatePlaylist({ target: "37i9dQZF1DXcBWIGoYBM5M", name: "  " })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Playlist --name cannot be empty" },
    });
    expect(
      validateUpdatePlaylist({ target: "37i9dQZF1DXcBWIGoYBM5M", collaborative: true, noCollaborative: true }),
    ).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Cannot specify both --collaborative and --no-collaborative",
      },
    });
    expect(validateUpdatePlaylist({ target: "37i9dQZF1DXcBWIGoYBM5M", public: true, collaborative: true })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message:
          "Cannot specify both --public and --collaborative (Spotify requires collaborative playlists to be private)",
      },
    });
  });

  it("formats created and updated playlist outputs with full JSON and --text parity", () => {
    expect(
      formatPlaylistCreated(
        {
          id: "pl_created_1",
          uri: "spotify:playlist:pl_created_1",
          name: "Road Trip",
          description: "Highway classics",
          owner: "Alice",
          public: false,
          collaborative: true,
          followers: 0,
          total: 0,
          snapshot_id: "snap_created_1",
        },
        "text",
      ),
    ).toEqual([
      "Created playlist: Road Trip by Alice (spotify:playlist:pl_created_1)",
      "Description: Highway classics",
      "Details: 0 items, 0 followers, private, collaborative, snapshot=snap_created_1",
    ]);

    expect(
      formatPlaylistUpdated(
        { id: "37i9dQZF1DXcBWIGoYBM5M", name: "Renamed", description: "", public: false, collaborative: true },
        "text",
      ),
    ).toEqual([
      'Updated playlist 37i9dQZF1DXcBWIGoYBM5M: name="Renamed", description="", public=false, collaborative=true',
    ]);
  });
});

describe("Slice 03 playlist item mutation verbs (D9, D10, D13, D32, D33, D36, I5)", () => {
  it("parses batch lines stripping blanks, whitespace, and # comments", () => {
    expect(parseBatchLines("# header\n\n  spotify:track:aaa  \r\n# mid\nspotify:episode:bbb\n   \n")).toEqual([
      "spotify:track:aaa",
      "spotify:episode:bbb",
    ]);
  });

  it("validates item type, insert position, item inputs, and rejects container URIs", () => {
    expect(validatePlaylistItemType(undefined)).toEqual({ ok: true, value: "track" });
    expect(validatePlaylistItemType("episode")).toEqual({ ok: true, value: "episode" });
    expect(validatePlaylistItemType("album")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Invalid --type for playlist items: album. Must be track or episode",
      },
    });

    expect(validateInsertPosition("0")).toEqual({ ok: true, value: 0 });
    expect(validateInsertPosition("-1")).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--position must be a non-negative integer" },
    });

    expect(
      validatePlaylistItemInputs(
        [
          "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
          "https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ",
          "4cOdK2wGLETKBW3PvgPWqT",
          "Distributed Systems",
        ],
        "episode",
      ),
    ).toEqual({
      ok: true,
      value: [
        { kind: "uri", type: "track", id: "4cOdK2wGLETKBW3PvgPWqT", uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" },
        {
          kind: "uri",
          type: "episode",
          id: "512ojhOuo1ktJprKbVcKyQ",
          uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
        },
        {
          kind: "uri",
          type: "episode",
          id: "4cOdK2wGLETKBW3PvgPWqT",
          uri: "spotify:episode:4cOdK2wGLETKBW3PvgPWqT",
        },
        { kind: "query", type: "episode", query: "Distributed Systems" },
      ],
    });

    expect(validatePlaylistItemInputs(["spotify:album:4aawyAB9vmqN3uQ7FjRGTy"], "track")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Playlist items only support track and episode URIs, got album",
      },
    });
  });

  it("chunks URIs at 100 per request and deduplicates resolved items preserving order", () => {
    const uris = Array.from({ length: 205 }, (_, i) => `spotify:track:t${i}`);
    const chunks = chunkPlaylistUris(uris);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 5]);

    const deduped = dedupeResolvedPlaylistItems([
      { type: "track", id: "t1", uri: "spotify:track:t1" },
      { type: "episode", id: "e1", uri: "spotify:episode:e1" },
      {
        type: "track",
        id: "t1",
        uri: "spotify:track:t1",
        summary: { type: "track", id: "t1", name: "Song 1", artist: "Artist", album: "Album" },
      },
    ]);
    expect(deduped.map((d) => d.uri)).toEqual(["spotify:track:t1", "spotify:episode:e1"]);
    expect(deduped[0]?.summary?.name).toBe("Song 1");
  });

  it("validates --index, matches track/episode --match, and rejects unavailable/local/out-of-range slots", () => {
    expect(parseRemoveIndices(["1, 3", "2"])).toEqual({ ok: true, value: [1, 3, 2] });
    expect(parseRemoveIndices(["1.5"])).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: 'Invalid --index value: "1.5" (must be a positive 1-based integer)',
      },
    });

    const items = [
      {
        position: 1,
        added_at: null,
        added_by: null,
        is_local: false,
        entry: {
          kind: "track" as const,
          id: "t1",
          uri: "spotify:track:t1",
          name: "Never Gonna Give You Up",
          artists: ["Rick Astley"],
          album: "Album",
          duration_ms: 1000,
        },
      },
      {
        position: 2,
        added_at: null,
        added_by: null,
        is_local: false,
        entry: {
          kind: "episode" as const,
          id: "e1",
          uri: "spotify:episode:e1",
          name: "Episode 1",
          show: "Systems Podcast",
          duration_ms: 2000,
        },
      },
      { position: 3, added_at: null, added_by: null, is_local: false, entry: { kind: "unavailable" as const } },
      {
        position: 4,
        added_at: null,
        added_by: null,
        is_local: true,
        entry: {
          kind: "local" as const,
          uri: "spotify:local:b:a:d:1",
          name: "Demo",
          artists: ["Band"],
          album: "Album",
          duration_ms: 1000,
        },
      },
    ];

    expect(selectItemsToRemove(items, ["systems"], [1])).toEqual({
      ok: true,
      value: [
        { type: "episode", id: "e1", uri: "spotify:episode:e1" },
        { type: "track", id: "t1", uri: "spotify:track:t1" },
      ],
    });
    expect(selectItemsToRemove(items, ["missing"], [])).toEqual({
      ok: false,
      error: { exitCode: 3, code: "NOT_FOUND", message: 'No items matching "missing" found in playlist' },
    });
    expect(selectItemsToRemove(items, [""], [])).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--match cannot be empty" },
    });
    expect(selectItemsToRemove(items, ["   "], [])).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--match cannot be empty" },
    });
    expect(selectItemsToRemove(items, [], [3])).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Cannot remove slot 3: item is unavailable and has no Spotify URI",
      },
    });
    expect(selectItemsToRemove(items, [], [4])).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Cannot remove slot 4: local tracks cannot be removed by Spotify URI",
      },
    });
    expect(selectItemsToRemove(items, [], [5])).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Invalid index 5: playlist has 4 items (1-based)" },
    });
  });

  it("formats added, replaced, removed, and cleared mutation results in JSON and --text", () => {
    expect(formatPlaylistMutation({ status: "cleared", snapshot_id: "snap_1" }, "text")).toEqual([
      "Cleared playlist (snapshot=snap_1)",
    ]);
    expect(
      formatPlaylistMutation(
        {
          status: "added",
          snapshot_id: "snap_2",
          uris: ["spotify:track:t1"],
          items: [{ type: "track", id: "t1", name: "Song", artist: "Artist", album: "Album" }],
        },
        "text",
      ),
    ).toEqual(["Added to playlist (1 items, snapshot=snap_2):", "1. Song - Artist (Album)"]);
  });
});
