import { describe, expect, it } from "bun:test";
import type { FetchFn } from "../api/client.js";
import { parseArgs } from "../cli.ts";
import { authError, ErrorCode, ExitCode, SpotifyCliError } from "../errors.js";
import { createLocalStoreMock } from "../integrations/local-store/mock.ts";
import { createCacheSession } from "../integrations/local-store/real-cache.ts";
import { createSpotifyApiMock } from "../integrations/spotify-api/mock.ts";
import { createRealSpotifyPlaylists } from "../integrations/spotify-api/real-playlists.ts";
import type { ParsedArgs } from "./index.js";
import { createPlaylistCommands } from "./playlists.ts";

function args(
  positional: string[] = [],
  flags: Record<string, string> = {},
  multiFlags: Record<string, string[]> = {},
  noCache = false,
): ParsedArgs {
  return { positional, flags, multiFlags, noCache };
}

function makeMockCacheFactory(store = createLocalStoreMock(), nowMs = () => 1_767_603_600_000) {
  return (bypass: boolean) =>
    createCacheSession(
      {
        readCache: store.readCache,
        writeCache: store.writeCache,
        now: nowMs,
      },
      bypass,
    );
}

function setup(files: Record<string, string> = {}, stdinText = "") {
  const mock = createSpotifyApiMock();
  const store = createLocalStoreMock();
  const outputs: unknown[] = [];
  const cmds = createPlaylistCommands({
    playlists: mock,
    readFile: (path) => {
      const content = files[path];
      if (content === undefined) throw new Error(`ENOENT: ${path}`);
      return content;
    },
    readStdin: () => stdinText,
    writeOutput: (data) => {
      outputs.push(data);
    },
    createCacheSession: makeMockCacheFactory(store),
  });
  return { mock, store, outputs, cmds };
}

describe("playlist inspect commands (PL-1, PL-2, PL-3, PL-10, D32-D34, D13)", () => {
  it("fetches playlist by URI, share URL, bare ID, and search query with additional_types=track,episode", async () => {
    const { mock, outputs, cmds } = setup();

    await cmds.playlistCommand(args(["spotify:playlist:37i9dQZF1DXcBWIGoYBM5M"]));
    expect(mock.lastQuery()).toBe("GET /playlists/37i9dQZF1DXcBWIGoYBM5M?additional_types=track,episode");
    expect(outputs[0]).toMatchObject({ id: "37i9dQZF1DXcBWIGoYBM5M", name: "Today's Top Hits", total: 2 });

    await cmds.playlistCommand(args(["Today's Top Hits"]));
    expect(outputs[1]).toMatchObject({
      id: "37i9dQZF1DXcBWIGoYBM5M",
      searched: [{ query: "Today's Top Hits" }],
    });

    await expect(cmds.playlistCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]))).rejects.toThrow(
      /Expected a playlist URI, got track/,
    );
    await expect(cmds.playlistCommand(args(["rename", "37i9dQZF1DXcBWIGoYBM5M", "New Name"]))).rejects.toThrow(
      /Unexpected argument: 37i9dQZF1DXcBWIGoYBM5M/,
    );
    await expect(cmds.playlistsCommand(args(["extra"]))).rejects.toThrow(/Unexpected argument: extra/);
    await expect(cmds.playlistItemsCommand(args(["37i9dQZF1DXcBWIGoYBM5M", "extra"]))).rejects.toThrow(
      /Unexpected argument: extra/,
    );
    await expect(cmds.playlistCreateCommand(args(["Road Trip", "extra"]))).rejects.toThrow(
      /Unexpected argument: extra/,
    );
    await expect(
      cmds.playlistUpdateCommand(args(["37i9dQZF1DXcBWIGoYBM5M", "extra"], { private: "" })),
    ).rejects.toThrow(/Unexpected argument: extra/);
  });

  it("lists user playlists and playlist items across tracks, episodes, unavailable, and local slots", async () => {
    const { mock, outputs, cmds } = setup();

    await cmds.playlistsCommand(args([], { limit: "20", offset: "0" }));
    expect(outputs[0]).toMatchObject({ total: 2, limit: 20, offset: 0 });
    await expect(cmds.playlistsCommand(args([], { limit: "51" }))).rejects.toThrow(/between 1 and 50/);

    mock.setPlaylistMode("mixed");
    await cmds.playlistItemsCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { limit: "2", offset: "2" }));
    expect(mock.lastQuery()).toBe(
      "GET /playlists/37i9dQZF1DXcBWIGoYBM5M/items?additional_types=track,episode&limit=2&offset=2",
    );
    expect(outputs[1]).toMatchObject({
      total: 4,
      offset: 2,
      items: [
        { position: 3, entry: { kind: "unavailable" } },
        { position: 4, entry: { kind: "local" } },
      ],
    });
  });
});

describe("playlist create & update commands (PL-4, PL-5, D6, D34, D37)", () => {
  it("creates and updates playlists while rejecting invalid targets and conflicting flags", async () => {
    const { mock, outputs, cmds } = setup();

    await cmds.playlistCreateCommand(args(["Road Trip"], { description: "Classics", collaborative: "" }));
    expect(mock.lastQuery()).toBe(
      'POST /me/playlists {"name":"Road Trip","description":"Classics","public":false,"collaborative":true}',
    );
    expect(outputs[0]).toMatchObject({ name: "Road Trip", public: false, collaborative: true });

    await expect(cmds.playlistCreateCommand(args(["Bad"], { public: "", collaborative: "" }))).rejects.toThrow(
      /collaborative playlists to be private/,
    );

    await cmds.playlistUpdateCommand(
      args(["https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"], { name: "Renamed", description: "" }),
    );
    expect(mock.lastQuery()).toBe('PUT /playlists/37i9dQZF1DXcBWIGoYBM5M {"name":"Renamed","description":""}');
    expect(outputs[1]).toEqual({ id: "37i9dQZF1DXcBWIGoYBM5M", name: "Renamed", description: "" });

    await expect(cmds.playlistUpdateCommand(args(["Today's Top Hits"], { name: "Oops" }))).rejects.toThrow(
      /Playlist mutations require a playlist URI, URL, or 22-character ID/,
    );
  });
});

describe("playlist add, replace, and remove commands (PL-6..PL-9, D13, D32, D33, D34, D36, I5)", () => {
  it("adds >100 items from --uris-file advancing --position per 100-URI chunk, and rejects missing files", async () => {
    const bulk = Array.from({ length: 105 }, (_, i) => `spotify:track:bulk${String(i + 1).padStart(18, "0")}`).join(
      "\n",
    );
    const { mock, outputs, cmds } = setup({ "bulk.txt": bulk });

    await cmds.playlistAddCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { "uris-file": "bulk.txt", position: "5" }));
    expect(mock.queries()).toEqual([
      "POST /playlists/37i9dQZF1DXcBWIGoYBM5M/items (100 uris, position=5)",
      "POST /playlists/37i9dQZF1DXcBWIGoYBM5M/items (5 uris, position=105)",
    ]);
    expect(outputs[0]).toMatchObject({ status: "added", snapshot_id: "snap_add_2" });

    await expect(
      cmds.playlistAddCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { "uris-file": "nope.txt" })),
    ).rejects.toThrow(/Cannot read --uris-file: nope.txt/);
  });

  it("replaces >100 items via PUT + POST chunks and clears via --clear", async () => {
    const bulk = Array.from({ length: 105 }, (_, i) => `spotify:track:bulk${String(i + 1).padStart(18, "0")}`).join(
      "\n",
    );
    const { mock, outputs, cmds } = setup({ "bulk.txt": bulk });

    await cmds.playlistReplaceCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { "uris-file": "bulk.txt" }));
    expect(mock.queries()).toEqual([
      "PUT /playlists/37i9dQZF1DXcBWIGoYBM5M/items (100 uris)",
      "POST /playlists/37i9dQZF1DXcBWIGoYBM5M/items (5 uris)",
    ]);
    expect(outputs[0]).toMatchObject({ status: "replaced", snapshot_id: "snap_add_1" });

    await cmds.playlistReplaceCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { clear: "" }));
    expect(outputs[1]).toEqual({ status: "cleared", snapshot_id: "snap_replace_2" });

    await expect(
      cmds.playlistReplaceCommand(
        args(["37i9dQZF1DXcBWIGoYBM5M", "spotify:track:4cOdK2wGLETKBW3PvgPWqT"], { clear: "" }),
      ),
    ).rejects.toThrow(/Cannot combine --clear with item inputs/);
  });

  it("removes by stdin -, --match (track/episode), and raw 1-based --index while rejecting unavailable/local/empty --match", async () => {
    const { mock, outputs, cmds } = setup({}, "# from stdin\nspotify:track:4cOdK2wGLETKBW3PvgPWqT\n");
    mock.setPlaylistMode("mixed");

    await cmds.playlistRemoveCommand(
      args(["37i9dQZF1DXcBWIGoYBM5M", "-"], { match: "systems", index: "1" }, { match: ["systems"], index: ["1"] }),
    );
    expect(outputs[0]).toMatchObject({
      status: "removed",
      uris: ["spotify:track:4cOdK2wGLETKBW3PvgPWqT", "spotify:episode:512ojhOuo1ktJprKbVcKyQ"],
    });

    await expect(cmds.playlistRemoveCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { index: "3" }))).rejects.toThrow(
      /item is unavailable/,
    );
    await expect(cmds.playlistRemoveCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { index: "4" }))).rejects.toThrow(
      /local tracks cannot be removed/,
    );
    await expect(cmds.playlistRemoveCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { match: "" }))).rejects.toThrow(
      /--match cannot be empty/,
    );
  });

  it("does not fail already-succeeded playlist mutations when post-mutation enrichment throws (PL-6..PL-8, D12, I8)", async () => {
    const mock = createSpotifyApiMock();
    const outputs: unknown[] = [];
    const cmds = createPlaylistCommands({
      playlists: {
        ...mock,
        lookupPlaylistItemSummary: async () => {
          throw authError("Session expired", ErrorCode.TOKEN_EXPIRED);
        },
      },
      readFile: () => {
        throw new Error("ENOENT");
      },
      readStdin: () => "",
      writeOutput: (data) => {
        outputs.push(data);
      },
      createCacheSession: makeMockCacheFactory(),
    });

    const playlistId = "37i9dQZF1DXcBWIGoYBM5M";
    const trackUri = "spotify:track:4cOdK2wGLETKBW3PvgPWqT";

    await cmds.playlistAddCommand(args([playlistId, trackUri]));
    expect(outputs[0]).toEqual({
      status: "added",
      snapshot_id: "snap_add_1",
      uris: [trackUri],
    });

    await cmds.playlistReplaceCommand(args([playlistId, trackUri]));
    expect(outputs[1]).toEqual({
      status: "replaced",
      snapshot_id: "snap_replace_1",
      uris: [trackUri],
    });

    await cmds.playlistRemoveCommand(args([playlistId, trackUri]));
    expect(outputs[2]).toEqual({
      status: "removed",
      snapshot_id: "snap_remove_1",
      uris: [trackUri],
    });
  });

  it("maps readStdin failure on '-' batch input to INVALID_ARGUMENT (exit 1) (PL-9, D13)", async () => {
    const mock = createSpotifyApiMock();
    const cmds = createPlaylistCommands({
      playlists: mock,
      readFile: () => {
        throw new Error("ENOENT");
      },
      readStdin: () => {
        throw new Error("EIO: stdin unavailable");
      },
      writeOutput: () => {},
      createCacheSession: makeMockCacheFactory(),
    });

    try {
      await cmds.playlistAddCommand(args(["37i9dQZF1DXcBWIGoYBM5M", "-"]));
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(SpotifyCliError);
      expect((error as SpotifyCliError).exitCode).toBe(ExitCode.ARGS);
      expect((error as SpotifyCliError).details.code).toBe(ErrorCode.INVALID_ARGUMENT);
    }
  });
});

describe("playlist boolean flags with =false (D13, D36, D37, I7)", () => {
  it("does not clear playlist when --clear=false is passed via parseArgs", async () => {
    const { mock, cmds } = setup();

    const parsed = parseArgs(["bun", "cli.ts", "playlist", "replace", "37i9dQZF1DXcBWIGoYBM5M", "--clear=false"]);
    await expect(cmds.playlistReplaceCommand(parsed.args)).rejects.toThrow(/Usage: spotify playlist replace/);
    expect(mock.queries()).toEqual([]);
  });

  it("replaces items instead of rejecting when --clear=false is passed with item inputs via parseArgs", async () => {
    const { mock, outputs, cmds } = setup();

    const parsed = parseArgs([
      "bun",
      "cli.ts",
      "playlist",
      "replace",
      "37i9dQZF1DXcBWIGoYBM5M",
      "--clear=false",
      "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
    ]);
    await cmds.playlistReplaceCommand(parsed.args);
    expect(mock.queries()).toEqual(["PUT /playlists/37i9dQZF1DXcBWIGoYBM5M/items (1 uris)"]);
    expect(outputs[0]).toMatchObject({ status: "replaced", uris: ["spotify:track:4cOdK2wGLETKBW3PvgPWqT"] });
  });

  it("leaves create boolean flags unset when --public=false, --private=false, or --collaborative=false are passed via parseArgs", async () => {
    const { mock, cmds } = setup();

    const parsed = parseArgs([
      "bun",
      "cli.ts",
      "playlist",
      "create",
      "Road Trip",
      "--public=false",
      "--private=false",
      "--collaborative=false",
    ]);
    await cmds.playlistCreateCommand(parsed.args);
    expect(mock.lastQuery()).toBe('POST /me/playlists {"name":"Road Trip"}');
  });

  it("leaves update boolean flags unset when --public=false is passed alone via parseArgs", async () => {
    const { mock, cmds } = setup();

    const parsed = parseArgs(["bun", "cli.ts", "playlist", "update", "37i9dQZF1DXcBWIGoYBM5M", "--public=false"]);
    await expect(cmds.playlistUpdateCommand(parsed.args)).rejects.toThrow(/At least one field must be provided/);
    expect(mock.queries()).toEqual([]);
  });

  it("ignores --private=false, --collaborative=false, and --no-collaborative=false alongside --name on update", async () => {
    const { mock, cmds } = setup();

    const parsed = parseArgs([
      "bun",
      "cli.ts",
      "playlist",
      "update",
      "37i9dQZF1DXcBWIGoYBM5M",
      "--name",
      "Renamed",
      "--private=false",
      "--collaborative=false",
      "--no-collaborative=false",
    ]);
    await cmds.playlistUpdateCommand(parsed.args);
    expect(mock.lastQuery()).toBe('PUT /playlists/37i9dQZF1DXcBWIGoYBM5M {"name":"Renamed"}');
  });

  it("rejects invalid boolean flag values passed directly to playlist handlers", async () => {
    const { cmds } = setup();

    await expect(cmds.playlistReplaceCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { clear: "maybe" }))).rejects.toThrow(
      /Invalid value for --clear: maybe/,
    );
    await expect(cmds.playlistCreateCommand(args(["Road Trip"], { public: "maybe" }))).rejects.toThrow(
      /Invalid value for --public: maybe/,
    );
    await expect(
      cmds.playlistUpdateCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { "no-collaborative": "maybe" })),
    ).rejects.toThrow(/Invalid value for --no-collaborative: maybe/);
  });
});

describe("playlist error propagation (D9, D13)", () => {
  it("preserves ErrorCode.RATE_LIMITED from real-playlists adapter on HTTP 429 failures", async () => {
    const fetch: FetchFn = async () => {
      throw new SpotifyCliError("Rate limited", ExitCode.API, {
        code: ErrorCode.RATE_LIMITED,
        status: 429,
      });
    };
    const cmds = createPlaylistCommands({
      playlists: createRealSpotifyPlaylists(fetch),
      writeOutput: () => {},
      createCacheSession: makeMockCacheFactory(),
    });

    let caught: unknown;
    try {
      await cmds.playlistCommand(args(["37i9dQZF1DXcBWIGoYBM5M"]));
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SpotifyCliError);
    if (!(caught instanceof SpotifyCliError)) {
      throw new Error("Expected SpotifyCliError");
    }
    expect(caught.exitCode).toBe(ExitCode.API);
    expect(caught.details.code).toBe(ErrorCode.RATE_LIMITED);
  });

  it("caches playlist reads, refreshes cached name on update, and honors --no-cache zero-I/O bypass (CA-5, CA-6)", async () => {
    const { mock, store, cmds } = setup();
    await cmds.playlistCommand(args(["spotify:playlist:37i9dQZF1DXcBWIGoYBM5M"]));
    await cmds.playlistUpdateCommand(args(["37i9dQZF1DXcBWIGoYBM5M"], { name: "Updated Mix" }));
    const stored = await store.readCache();
    expect(stored.kind).toBe("present");
    if (stored.kind === "present") {
      expect(stored.data.entries["playlist:37i9dQZF1DXcBWIGoYBM5M"]?.summary.name).toBe("Updated Mix");
    }

    const readsBefore = store.cacheReadCount();
    const writesBefore = store.cacheWriteCount();
    await cmds.playlistAddCommand(
      args(["37i9dQZF1DXcBWIGoYBM5M", "spotify:track:4cOdK2wGLETKBW3PvgPWqT"], {}, {}, true),
    );
    expect(store.cacheReadCount()).toBe(readsBefore);
    expect(store.cacheWriteCount()).toBe(writesBefore);
    expect(mock.callCount()).toBeGreaterThan(0);
  });
});
