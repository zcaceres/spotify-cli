import { describe, expect, it } from "bun:test";
import type { FetchFn } from "../api/client.js";
import { apiError, authError, ErrorCode, ExitCode, SpotifyCliError } from "../errors.js";
import { createLocalStoreMock } from "../integrations/local-store/mock.ts";
import { createCacheSession } from "../integrations/local-store/real-cache.ts";
import { createSpotifyApiMock } from "../integrations/spotify-api/mock.ts";
import { createRealSpotifyCatalog } from "../integrations/spotify-api/real-catalog.ts";
import { createCatalogCommands } from "./catalog.ts";
import type { ParsedArgs } from "./index.js";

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
  const cmds = createCatalogCommands({
    catalog: mock,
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

describe("catalog search & core music commands (CL-1..CL-4, D2, D6, D10, D13)", () => {
  it("runs multi-type search (including audiobook), track, track find, album, album tracks, artist, and artist albums", async () => {
    const { mock, outputs, cmds } = setup();

    await cmds.searchCommand(args(["rick", "astley"], { type: "track,playlist,audiobook", limit: "5" }));
    expect(outputs[0]).toMatchObject({ query: "rick astley", types: ["track", "playlist", "audiobook"] });

    await cmds.trackCommand(args(["Never Gonna Give You Up"]));
    expect(outputs[1]).toMatchObject({
      id: "4cOdK2wGLETKBW3PvgPWqT",
      searched: [{ query: "Never Gonna Give You Up" }],
    });

    await cmds.trackFindCommand(args([], { title: "Never Gonna Give You Up", artist: "Rick Astley" }));
    expect(outputs[2]).toMatchObject({ id: "4cOdK2wGLETKBW3PvgPWqT" });

    await cmds.albumCommand(args(["https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy"]));
    expect(outputs[3]).toMatchObject({ id: "4aawyAB9vmqN3uQ7FjRGTy" });

    await cmds.albumTracksCommand(args(["4aawyAB9vmqN3uQ7FjRGTy"], { limit: "2", offset: "0" }));
    expect(outputs[4]).toMatchObject({ total: 2, limit: 2, offset: 0 });

    await cmds.artistCommand(args(["0gxyHStUsqpMadRV0Di1Qt"]));
    expect(outputs[5]).toMatchObject({ id: "0gxyHStUsqpMadRV0Di1Qt", name: "Rick Astley" });

    await cmds.artistAlbumsCommand(args(["Rick Astley"], { "include-groups": "album,single", limit: "5" }));
    expect(mock.lastQuery()).toBe("GET /artists/0gxyHStUsqpMadRV0Di1Qt/albums?include_groups=album,single&limit=5");
    expect(outputs[6]).toMatchObject({ total: 2 });

    await expect(cmds.trackCommand(args(["spotify:album:4aawyAB9vmqN3uQ7FjRGTy"]))).rejects.toThrow(
      /Expected a track URI, got album/,
    );
    await expect(cmds.artistCommand(args(["0gxyHStUsqpMadRV0Di1Qt", "extra"]))).rejects.toThrow(
      /Unexpected argument: extra/,
    );
    await expect(cmds.searchCommand(args(["rock"], { type: "podcast" }))).rejects.toThrow(/Invalid search type/);
  });

  it("trackFindCommand requests limit=10 and skips leading null search slots (CL-2, I2)", async () => {
    const mock = createSpotifyApiMock();
    const outputs: unknown[] = [];
    let requestedLimit: number | undefined;
    const cmds = createCatalogCommands({
      catalog: {
        ...mock,
        searchCatalog: async (input) => {
          requestedLimit = input.limit;
          return {
            ok: true,
            value: {
              tracks: {
                items: [
                  null,
                  ...(input.limit === 1
                    ? []
                    : [
                        {
                          id: "4cOdK2wGLETKBW3PvgPWqT",
                          uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
                          name: "Never Gonna Give You Up",
                          artists: [{ name: "Rick Astley" }],
                          album: { name: "Whenever You Need Somebody" },
                          duration_ms: 213573,
                        },
                      ]),
                ],
                total: 2,
                limit: input.limit ?? 10,
                offset: 0,
              },
            },
          };
        },
      },
      writeOutput: (data) => {
        outputs.push(data);
      },
      createCacheSession: makeMockCacheFactory(),
    });

    await cmds.trackFindCommand(args([], { title: "Never Gonna Give You Up", artist: "Rick Astley" }));
    expect(requestedLimit).toBe(10);
    expect(outputs[0]).toMatchObject({ id: "4cOdK2wGLETKBW3PvgPWqT" });
  });
});

describe("shows, episodes, and audiobooks commands (CL-5..CL-7, D2, D10)", () => {
  it("fetches show, show episodes, episode, audiobook, and audiobook chapters", async () => {
    const { outputs, cmds } = setup();

    await cmds.showCommand(args(["Systems Podcast"]));
    expect(outputs[0]).toMatchObject({ id: "4rOoJ6Egrf8K2IrywzwOMk", searched: [{ query: "Systems Podcast" }] });

    await cmds.showEpisodesCommand(args(["4rOoJ6Egrf8K2IrywzwOMk"], { limit: "2" }));
    expect(outputs[1]).toMatchObject({ total: 2 });

    await cmds.episodeCommand(args(["spotify:episode:512ojhOuo1ktJprKbVcKyQ"]));
    expect(outputs[2]).toMatchObject({ id: "512ojhOuo1ktJprKbVcKyQ", show: "Systems Podcast" });

    await cmds.audiobookCommand(args(["Designing Data-Intensive Applications"]));
    expect(outputs[3]).toMatchObject({ id: "7iHfbu1YPACw6oZPAFJtqe", total_chapters: 12 });

    await cmds.audiobookChaptersCommand(args(["7iHfbu1YPACw6oZPAFJtqe"], { limit: "2" }));
    expect(outputs[4]).toMatchObject({ total: 2 });

    await expect(cmds.audiobookCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]))).rejects.toThrow(
      /Expected an audiobook URI, got track/,
    );
  });
});

describe("library saved lists, followed artists, and 40-URI /me/library mutations (CL-8, CL-9, D43, I5, I8)", () => {
  it("chunks >40 URIs on /me/library, supports --uris-file and stdin -, and catches enrichment throws", async () => {
    const bulk = Array.from(
      { length: 45 },
      (_, index) => `spotify:track:bulk${String(index + 1).padStart(18, "0")}`,
    ).join("\n");
    const { mock, outputs, cmds } = setup({ "bulk.txt": bulk }, "# piped\nspotify:audiobook:7iHfbu1YPACw6oZPAFJtqe\n");

    await cmds.saveTracksCommand(args([], { "uris-file": "bulk.txt" }));
    expect(mock.queries()).toEqual(["PUT /me/library (40 uris)", "PUT /me/library (5 uris)"]);
    expect(outputs[0]).toMatchObject({ status: "saved" });

    await cmds.saveAudiobooksCommand(args(["-"]));
    expect(outputs[1]).toMatchObject({
      status: "saved",
      uris: ["spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe"],
      ids: ["7iHfbu1YPACw6oZPAFJtqe"],
    });

    await cmds.followCommand(args(["Rick Astley"]));
    expect(outputs[2]).toMatchObject({ status: "followed", ids: ["0gxyHStUsqpMadRV0Di1Qt"] });

    await cmds.followingCommand(args([], { limit: "1", after: "0gxyHStUsqpMadRV0Di1Qt" }));
    expect(outputs[3]).toMatchObject({ total: 2, after: "0gxyHStUsqpMadRV0Di1Qt" });

    await expect(cmds.saveTracksCommand(args([], { "uris-file": "missing.txt" }))).rejects.toThrow(
      /Cannot read --uris-file: missing.txt/,
    );

    const throwingOutputs: unknown[] = [];
    const throwingCmds = createCatalogCommands({
      catalog: {
        ...mock,
        lookupCatalogItemSummary: async () => {
          throw authError("Session expired", ErrorCode.TOKEN_EXPIRED);
        },
      },
      writeOutput: (data) => {
        throwingOutputs.push(data);
      },
      createCacheSession: makeMockCacheFactory(),
    });
    await throwingCmds.saveTracksCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(throwingOutputs[0]).toEqual({
      status: "saved",
      uris: ["spotify:track:4cOdK2wGLETKBW3PvgPWqT"],
      ids: ["4cOdK2wGLETKBW3PvgPWqT"],
    });
  });

  it("maps readStdin failure on '-' batch input to INVALID_ARGUMENT (exit 1) (CL-9, D13, D43)", async () => {
    const mock = createSpotifyApiMock();
    const cmds = createCatalogCommands({
      catalog: mock,
      readStdin: () => {
        throw new Error("EIO: stdin unreadable");
      },
      writeOutput: () => {},
      createCacheSession: makeMockCacheFactory(),
    });

    let caught: unknown;
    try {
      await cmds.saveTracksCommand(args(["-"]));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SpotifyCliError);
    if (caught instanceof SpotifyCliError) {
      expect(caught.exitCode).toBe(ExitCode.ARGS);
      expect(caught.details.code).toBe(ErrorCode.INVALID_ARGUMENT);
      expect(caught.message).toBe("Cannot read stdin (-)");
    }
  });
});

describe("user profile, top items, deprecated endpoints, and error propagation (CL-10..CL-12, D3, D13)", () => {
  it("normalizes shorthand --time-range, handles user me, and maps 403/404 to DEPRECATED and 429 to RATE_LIMITED", async () => {
    const { mock, outputs, cmds } = setup();

    await cmds.meCommand(args());
    expect(outputs[0]).toMatchObject({ id: "jane_listener", product: "premium" });

    await cmds.topCommand(args(["tracks"], { "time-range": "short", limit: "5" }));
    expect(mock.lastQuery()).toBe("GET /me/top/tracks?time_range=short_term&limit=5");
    expect(outputs[1]).toMatchObject({ type: "tracks", total: 1 });

    const fetch: FetchFn = async (path) => {
      if (path.startsWith("/audio-features/")) {
        throw apiError("Forbidden", { code: ErrorCode.FORBIDDEN, status: 403 });
      }
      if (path === "/recommendations") {
        throw apiError("Not Found", { code: ErrorCode.NOT_FOUND, status: 404 });
      }
      throw new SpotifyCliError("Rate limited", ExitCode.API, { code: ErrorCode.RATE_LIMITED, status: 429 });
    };
    const realCmds = createCatalogCommands({
      catalog: createRealSpotifyCatalog(fetch),
      writeOutput: () => {},
      createCacheSession: makeMockCacheFactory(),
    });

    let featuresErr: unknown;
    try {
      await realCmds.audioFeaturesCommand(args(["4cOdK2wGLETKBW3PvgPWqT"]));
    } catch (error) {
      featuresErr = error;
    }
    expect(featuresErr).toBeInstanceOf(SpotifyCliError);
    if (featuresErr instanceof SpotifyCliError) {
      expect(featuresErr.details.code).toBe(ErrorCode.DEPRECATED);
    }

    let recsErr: unknown;
    try {
      await realCmds.recommendationsCommand(args([], { "seed-genres": "pop" }));
    } catch (error) {
      recsErr = error;
    }
    expect(recsErr).toBeInstanceOf(SpotifyCliError);
    if (recsErr instanceof SpotifyCliError) {
      expect(recsErr.details.code).toBe(ErrorCode.DEPRECATED);
    }

    let rlErr: unknown;
    try {
      await realCmds.meCommand(args());
    } catch (error) {
      rlErr = error;
    }
    expect(rlErr).toBeInstanceOf(SpotifyCliError);
    if (rlErr instanceof SpotifyCliError) {
      expect(rlErr.details.code).toBe(ErrorCode.RATE_LIMITED);
    }
  });

  it("propagates API_ERROR instead of NOT_FOUND when /search returns malformed payload during search-then-act (CL-12, D5, I2)", async () => {
    const malformedFetch: FetchFn = async <T = unknown>(): Promise<T> => ({ broken: true }) as T;
    const realCmds = createCatalogCommands({
      catalog: createRealSpotifyCatalog(malformedFetch),
      writeOutput: () => {},
      createCacheSession: makeMockCacheFactory(),
    });

    let realErr: unknown;
    try {
      await realCmds.trackCommand(args(["Never Gonna Give You Up"]));
    } catch (error) {
      realErr = error;
    }
    expect(realErr).toBeInstanceOf(SpotifyCliError);
    if (realErr instanceof SpotifyCliError) {
      expect(realErr.exitCode).toBe(ExitCode.API);
      expect(realErr.details.code).toBe(ErrorCode.API_ERROR);
      expect(realErr.message).toBe("Invalid search response from Spotify");
    }

    const { mock, cmds } = setup();
    mock.setCatalogMode("malformed");
    let mockErr: unknown;
    try {
      await cmds.trackCommand(args(["Never Gonna Give You Up"]));
    } catch (error) {
      mockErr = error;
    }
    expect(mockErr).toBeInstanceOf(SpotifyCliError);
    if (mockErr instanceof SpotifyCliError) {
      expect(mockErr.exitCode).toBe(ExitCode.API);
      expect(mockErr.details.code).toBe(ErrorCode.API_ERROR);
      expect(mockErr.message).toBe("Invalid search response from Spotify");
    }
  });

  it("passively warms cache on track read so library save skips lookup, and honors --no-cache zero I/O (CA-5, CA-6)", async () => {
    const { mock, store, cmds } = setup();
    await cmds.trackCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(mock.callCount()).toBe(1);
    expect(store.cacheWriteCount()).toBe(1);

    await cmds.saveTracksCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(mock.callCount()).toBe(2); // PUT /me/library only (0 lookup)

    const readsBefore = store.cacheReadCount();
    const writesBefore = store.cacheWriteCount();
    await cmds.saveTracksCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"], {}, {}, true));
    expect(mock.callCount()).toBe(4); // PUT /me/library + live lookup
    expect(store.cacheReadCount()).toBe(readsBefore);
    expect(store.cacheWriteCount()).toBe(writesBefore);
  });

  it("passively warms cache on track features search-then-act so library save skips lookup, and honors --no-cache zero I/O (CA-5, CA-6, D8)", async () => {
    const { mock, store, cmds } = setup();
    await cmds.audioFeaturesCommand(args(["Never Gonna Give You Up"]));
    expect(mock.callCount()).toBe(2); // search + GET /audio-features/{id}
    expect(store.cacheWriteCount()).toBe(1);

    await cmds.saveTracksCommand(args(["spotify:track:4cOdK2wGLETKBW3PvgPWqT"]));
    expect(mock.callCount()).toBe(3); // PUT /me/library only (0 lookup)

    const bypass = setup();
    await bypass.cmds.audioFeaturesCommand(args(["Never Gonna Give You Up"], {}, {}, true));
    expect(bypass.mock.callCount()).toBe(2);
    expect(bypass.store.cacheReadCount()).toBe(0);
    expect(bypass.store.cacheWriteCount()).toBe(0);
  });

  it("passively caches 'unknown' when episode show is omitted or audiobook authors are empty (CA-5, D1, I1)", async () => {
    const epId = "512ojhOuo1ktJprKbVcKyQ";
    const abId = "7iHfbu1YPACw6oZPAFJtqe";
    const mock = createSpotifyApiMock();
    const store = createLocalStoreMock();
    const cmds = createCatalogCommands({
      catalog: {
        ...mock,
        getEpisode: async () => ({
          ok: true,
          value: {
            id: epId,
            uri: `spotify:episode:${epId}`,
            name: "Standalone Episode",
            duration_ms: 60_000,
          },
        }),
        getAudiobook: async () => ({
          ok: true,
          value: {
            id: abId,
            uri: `spotify:audiobook:${abId}`,
            name: "Anonymous Book",
            authors: [],
            narrators: [],
            total_chapters: 1,
          },
        }),
      },
      writeOutput: () => {},
      createCacheSession: makeMockCacheFactory(store),
    });

    await cmds.episodeCommand(args([`spotify:episode:${epId}`]));
    await cmds.audiobookCommand(args([`spotify:audiobook:${abId}`]));

    const cacheState = await store.readCache();
    expect(cacheState.kind).toBe("present");
    if (cacheState.kind === "present") {
      expect(cacheState.data.entries[`episode:${epId}`]?.summary).toEqual({
        type: "episode",
        id: epId,
        name: "Standalone Episode",
        show: "unknown",
      });
      expect(cacheState.data.entries[`audiobook:${abId}`]?.summary).toEqual({
        type: "audiobook",
        id: abId,
        name: "Anonymous Book",
        authors: "unknown",
      });
    }
  });
});
