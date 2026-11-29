import { describe, expect, it } from "bun:test";
import { createSpotifyApiMock } from "../integrations/spotify-api/mock.ts";
import type { ParsedArgs } from "./index.js";
import { createPlaylistCommands } from "./playlists.ts";

function args(
  positional: string[] = [],
  flags: Record<string, string> = {},
  multiFlags: Record<string, string[]> = {},
): ParsedArgs {
  return { positional, flags, multiFlags };
}

function setup(files: Record<string, string> = {}, stdinText = "") {
  const mock = createSpotifyApiMock();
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
  });
  return { mock, outputs, cmds };
}

describe("playlist inspect commands (PL-1, PL-2, PL-3, PL-10, D32-D34, D38)", () => {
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

describe("playlist create & update commands (PL-4, PL-5, D4, D34, D37)", () => {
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

describe("playlist add, replace, and remove commands (PL-6..PL-9, D32-D36, D38, I5)", () => {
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
});
