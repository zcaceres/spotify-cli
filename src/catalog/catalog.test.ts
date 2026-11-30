import { describe, expect, it } from "bun:test";
import {
  formatAlbumLines,
  formatAlbumTracksLines,
  formatArtistAlbumsLines,
  formatArtistLines,
  formatSearchResultsLines,
  formatTrackLines,
} from "./format.ts";
import {
  parseAlbum,
  parseAlbumTracks,
  parseArtist,
  parseArtistAlbums,
  parseSearchResults,
  parseTrack,
  validateArtistAlbumGroups,
  validateCatalogPagination,
  validateCatalogTarget,
  validateSearchInput,
  validateTrackFindInput,
} from "./verbs.ts";

describe("validateCatalogPagination (D13, D44, I7)", () => {
  it("accepts omitted bounds and valid integers within range", () => {
    expect(validateCatalogPagination({}, 50)).toEqual({ ok: true, value: {} });
    expect(validateCatalogPagination({ limit: "1", offset: "0" }, 50)).toEqual({
      ok: true,
      value: { limit: 1, offset: 0 },
    });
    expect(validateCatalogPagination({ limit: "50", offset: "20" }, 50)).toEqual({
      ok: true,
      value: { limit: 50, offset: 20 },
    });
  });

  it("rejects out-of-range, negative, float, and trailing-character values", () => {
    expect(validateCatalogPagination({ limit: "0" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
    expect(validateCatalogPagination({ limit: "51" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
    expect(validateCatalogPagination({ limit: "10abc" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
    expect(validateCatalogPagination({ offset: "-1" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--offset must be a non-negative integer" },
    });
    expect(validateCatalogPagination({ offset: "1.5" }, 50)).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--offset must be a non-negative integer" },
    });
  });
});

describe("validateSearchInput (CL-1, D40, D44, I7)", () => {
  it("defaults --type to track and accepts deduplicated valid types including audiobook", () => {
    expect(validateSearchInput({ query: "daft punk" })).toEqual({
      ok: true,
      value: { query: "daft punk", types: ["track"] },
    });
    expect(
      validateSearchInput({
        query: "  rick astley ",
        type: "track, playlist, audiobook, track",
        limit: "5",
        offset: "0",
      }),
    ).toEqual({
      ok: true,
      value: { query: "rick astley", types: ["track", "playlist", "audiobook"], limit: 5, offset: 0 },
    });
  });

  it("rejects empty queries, unknown search types, and invalid pagination", () => {
    expect(validateSearchInput({ query: "   " })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify search <query> [--type track,album,...] [--limit N] [--offset N]",
      },
    });
    expect(validateSearchInput({ query: "daft punk", type: "podcast" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: 'Invalid search type "podcast". Valid types: track, album, artist, playlist, show, episode, audiobook',
      },
    });
    expect(validateSearchInput({ query: "daft punk", limit: "51" })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
  });
});

describe("validateCatalogTarget, validateTrackFindInput, validateArtistAlbumGroups (CL-2..CL-4, D7, D42, D44)", () => {
  it("accepts matching URI, share URL, 22-char ID, and search query, and rejects mismatched URI types", () => {
    expect(
      validateCatalogTarget("spotify:track:4cOdK2wGLETKBW3PvgPWqT", "track", "Usage: spotify track <target>"),
    ).toEqual({ ok: true, value: { kind: "id", id: "4cOdK2wGLETKBW3PvgPWqT" } });
    expect(
      validateCatalogTarget(
        "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy?si=1",
        "album",
        "Usage: spotify album <target>",
      ),
    ).toEqual({ ok: true, value: { kind: "id", id: "4aawyAB9vmqN3uQ7FjRGTy" } });
    expect(validateCatalogTarget("0gxyHStUsqpMadRV0Di1Qt", "artist", "Usage: spotify artist <target>")).toEqual({
      ok: true,
      value: { kind: "id", id: "0gxyHStUsqpMadRV0Di1Qt" },
    });
    expect(validateCatalogTarget("Rick Astley", "artist", "Usage: spotify artist <target>")).toEqual({
      ok: true,
      value: { kind: "query", query: "Rick Astley" },
    });
    expect(
      validateCatalogTarget("spotify:album:4aawyAB9vmqN3uQ7FjRGTy", "track", "Usage: spotify track <target>"),
    ).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Expected a track URI, got album" },
    });
    expect(
      validateCatalogTarget("spotify:artist:0gxyHStUsqpMadRV0Di1Qt", "album", "Usage: spotify album <target>"),
    ).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Expected an album URI, got artist" },
    });
    expect(
      validateCatalogTarget("spotify:track:4cOdK2wGLETKBW3PvgPWqT", "artist", "Usage: spotify artist <target>"),
    ).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Expected an artist URI, got track" },
    });
  });

  it("validates track find flags and escapes quotes in the search filter query", () => {
    expect(validateTrackFindInput({ title: 'Never "Gonna" Give', artist: "Rick Astley" })).toEqual({
      ok: true,
      value: {
        title: 'Never "Gonna" Give',
        artist: "Rick Astley",
        query: 'track:"Never \\"Gonna\\" Give" artist:"Rick Astley"',
      },
    });
    expect(validateTrackFindInput({ title: "   ", artist: "Rick Astley" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify track find --title <title> --artist <artist>",
      },
    });
  });

  it("validates --include-groups on artist albums", () => {
    expect(validateArtistAlbumGroups(undefined)).toEqual({ ok: true, value: undefined });
    expect(validateArtistAlbumGroups("album, single, album")).toEqual({
      ok: true,
      value: ["album", "single"],
    });
    expect(validateArtistAlbumGroups("mixtape")).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: 'Invalid --include-groups value "mixtape". Valid values: album, single, appears_on, compilation',
      },
    });
  });
});

describe("parseSearchResults, parseTrack, parseAlbum, parseAlbumTracks, parseArtist, parseArtistAlbums (D5, D45, I2)", () => {
  it("strips null slots in search buckets and normalizes multi-type results", () => {
    const parsed = parseSearchResults(
      {
        tracks: {
          items: [
            null,
            {
              id: "4cOdK2wGLETKBW3PvgPWqT",
              uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
              name: "Never Gonna Give You Up",
              artists: [{ name: "Rick Astley" }],
              album: { name: "Whenever You Need Somebody" },
              duration_ms: 213573,
            },
          ],
          total: 1,
          limit: 5,
          offset: 0,
        },
        playlists: {
          items: [
            null,
            {
              id: "37i9dQZF1DXcBWIGoYBM5M",
              uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
              name: "Today's Top Hits",
              owner: { display_name: "Spotify" },
              items: { total: 2 },
            },
          ],
          total: 2,
          limit: 5,
          offset: 0,
        },
      },
      "rick astley",
      ["track", "playlist"],
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.tracks?.items).toHaveLength(1);
    expect(parsed.value.playlists?.items).toHaveLength(1);
    expect(formatSearchResultsLines(parsed.value, "text")).toEqual([
      "Tracks (1 of 1):",
      "1. Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody, 3:34) [id=4cOdK2wGLETKBW3PvgPWqT]",
      "Playlists (1 of 2):",
      "1. Today's Top Hits by Spotify (2 items) [id=37i9dQZF1DXcBWIGoYBM5M]",
    ]);
  });

  it("normalizes and formats track, album, album tracks, artist, and artist albums with full parity", () => {
    const track = parseTrack(
      {
        id: "4cOdK2wGLETKBW3PvgPWqT",
        uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
        name: "Never Gonna Give You Up",
        artists: [{ name: "Rick Astley" }],
        album: { name: "Whenever You Need Somebody" },
        duration_ms: 213573,
        explicit: false,
        track_number: 1,
        disc_number: 1,
      },
      [
        {
          query: "Never Gonna Give You Up",
          match: {
            type: "track",
            id: "4cOdK2wGLETKBW3PvgPWqT",
            name: "Never Gonna Give You Up",
            artist: "Rick Astley",
            album: "Whenever You Need Somebody",
          },
        },
      ],
    );
    expect(track.ok).toBe(true);
    if (track.ok) {
      expect(formatTrackLines(track.value, "text")).toEqual([
        "Never Gonna Give You Up - Rick Astley",
        "Album: Whenever You Need Somebody",
        "Duration: 3:34 | Explicit: no | Track: 1 | Disc: 1",
        "URI: spotify:track:4cOdK2wGLETKBW3PvgPWqT",
        'Searched: "Never Gonna Give You Up" -> Never Gonna Give You Up (4cOdK2wGLETKBW3PvgPWqT)',
      ]);
    }

    const album = parseAlbum({
      id: "4aawyAB9vmqN3uQ7FjRGTy",
      uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
      name: "Whenever You Need Somebody",
      artists: [{ name: "Rick Astley" }],
      album_type: "album",
      release_date: "1987-11-16",
      total_tracks: 10,
    });
    expect(album.ok).toBe(true);
    if (album.ok) {
      expect(formatAlbumLines(album.value, "text")).toEqual([
        "Whenever You Need Somebody - Rick Astley",
        "Type: album | Released: 1987-11-16 | Tracks: 10",
        "URI: spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
      ]);
    }

    const albumTracks = parseAlbumTracks({
      items: [
        {
          id: "4cOdK2wGLETKBW3PvgPWqT",
          uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
          name: "Never Gonna Give You Up",
          artists: [{ name: "Rick Astley" }],
          duration_ms: 213573,
          track_number: 1,
          disc_number: 1,
          explicit: false,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(albumTracks.ok).toBe(true);
    if (albumTracks.ok) {
      expect(formatAlbumTracksLines(albumTracks.value, "text")).toEqual([
        "Album tracks (1-1 of 1):",
        "1. Never Gonna Give You Up - Rick Astley (3:34) [id=4cOdK2wGLETKBW3PvgPWqT]",
      ]);
    }

    const artist = parseArtist({
      id: "0gxyHStUsqpMadRV0Di1Qt",
      uri: "spotify:artist:0gxyHStUsqpMadRV0Di1Qt",
      name: "Rick Astley",
      genres: ["pop", "synth-pop"],
      followers: { total: 5100000 },
      popularity: 78,
    });
    expect(artist.ok).toBe(true);
    if (artist.ok) {
      expect(formatArtistLines(artist.value, "text")).toEqual([
        "Rick Astley",
        "Genres: pop, synth-pop | Followers: 5100000 | Popularity: 78",
        "URI: spotify:artist:0gxyHStUsqpMadRV0Di1Qt",
      ]);
    }

    const artistAlbums = parseArtistAlbums({
      items: [
        {
          id: "4aawyAB9vmqN3uQ7FjRGTy",
          uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
          name: "Whenever You Need Somebody",
          artists: [{ name: "Rick Astley" }],
          album_type: "album",
          release_date: "1987-11-16",
          total_tracks: 10,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(artistAlbums.ok).toBe(true);
    if (artistAlbums.ok) {
      expect(formatArtistAlbumsLines(artistAlbums.value, "text")).toEqual([
        "Artist albums (1-1 of 1):",
        "1. Whenever You Need Somebody (album, 1987-11-16, 10 tracks) [id=4aawyAB9vmqN3uQ7FjRGTy]",
      ]);
    }
  });

  it("rejects malformed Spotify payloads and search envelopes missing requested buckets with API_ERROR", () => {
    expect(parseSearchResults("bad", "x", ["track"]).ok).toBe(false);
    expect(parseSearchResults({ broken: true }, "x", ["track"])).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" },
    });
    expect(
      parseSearchResults({ tracks: { items: [], total: 0, limit: 10, offset: 0 } }, "x", ["track", "album"]),
    ).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid search response from Spotify" },
    });
    expect(parseTrack({ wrong: true }).ok).toBe(false);
    expect(parseAlbum(null).ok).toBe(false);
    expect(parseAlbumTracks({}).ok).toBe(false);
    expect(parseArtist({}).ok).toBe(false);
    expect(parseArtistAlbums({}).ok).toBe(false);
  });
});
