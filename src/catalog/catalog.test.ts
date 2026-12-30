import { describe, expect, it } from "bun:test";
import {
  formatAlbumLines,
  formatAlbumTracksLines,
  formatArtistAlbumsLines,
  formatArtistLines,
  formatAudiobookChaptersLines,
  formatAudiobookLines,
  formatAudioFeaturesLines,
  formatEpisodeLines,
  formatFollowedArtistsLines,
  formatLibraryMutationLines,
  formatRecommendationsLines,
  formatSavedAlbumsLines,
  formatSavedAudiobooksLines,
  formatSavedEpisodesLines,
  formatSavedShowsLines,
  formatSavedTracksLines,
  formatSearchResultsLines,
  formatShowEpisodesLines,
  formatShowLines,
  formatTopItemsLines,
  formatTrackLines,
  formatUserProfileLines,
} from "./format.ts";
import {
  chunkLibraryUris,
  dedupeLibraryItems,
  parseAlbum,
  parseAlbumTracks,
  parseArtist,
  parseArtistAlbums,
  parseAudiobook,
  parseAudiobookChapters,
  parseAudioFeatures,
  parseCatalogBatchLines,
  parseEpisode,
  parseFollowedArtists,
  parseRecommendations,
  parseSavedAlbums,
  parseSavedAudiobooks,
  parseSavedEpisodes,
  parseSavedShows,
  parseSavedTracks,
  parseSearchResults,
  parseShow,
  parseShowEpisodes,
  parseTopItems,
  parseTrack,
  parseUserProfile,
  validateArtistAlbumGroups,
  validateCatalogPagination,
  validateCatalogTarget,
  validateFollowingPagination,
  validateLibraryInputs,
  validateRecommendationsInput,
  validateSearchInput,
  validateTopInput,
  validateTrackFindInput,
} from "./verbs.ts";

describe("validateCatalogPagination (D13, I7)", () => {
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

describe("validateSearchInput (CL-1, D2, D13, I7)", () => {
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

describe("validateCatalogTarget, validateTrackFindInput, validateArtistAlbumGroups (CL-2..CL-4, D7, D10, D13)", () => {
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

describe("parseSearchResults, parseTrack, parseAlbum, parseAlbumTracks, parseArtist, parseArtistAlbums (D5, I2)", () => {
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
      "Tracks (1-1 of 1):",
      "1. Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody, 3:34) [id=4cOdK2wGLETKBW3PvgPWqT]",
      "Playlists (1-1 of 2):",
      "1. Today's Top Hits by Spotify (2 items) [id=37i9dQZF1DXcBWIGoYBM5M]",
    ]);
  });

  it("formats episode release_date, non-zero offsets, and past-the-end search pages in --text mode (CL-1, D1, I1)", () => {
    expect(
      formatSearchResultsLines(
        {
          query: "systems",
          types: ["episode", "track"],
          episodes: {
            items: [
              {
                id: "512ojhOuo1ktJprKbVcKyQ",
                uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
                name: "Episode 1: Distributed Systems",
                show: "Systems Podcast",
                duration_ms: 1800000,
                release_date: "2026-01-10",
              },
              {
                id: "6b7c8d9e0f1a2b3c4d5e6f",
                uri: "spotify:episode:6b7c8d9e0f1a2b3c4d5e6f",
                name: "Bonus Q&A",
                show: "Systems Podcast",
                duration_ms: 600000,
                release_date: "",
              },
            ],
            total: 25,
            limit: 2,
            offset: 10,
          },
          tracks: {
            items: [],
            total: 4,
            limit: 2,
            offset: 10,
          },
        },
        "text",
      ),
    ).toEqual([
      "No tracks on this page (total=4, offset=10, limit=2)",
      "Episodes (11-12 of 25):",
      "11. Episode 1: Distributed Systems - Systems Podcast (2026-01-10, 30:00) [id=512ojhOuo1ktJprKbVcKyQ]",
      "12. Bonus Q&A - Systems Podcast (10:00) [id=6b7c8d9e0f1a2b3c4d5e6f]",
    ]);

    expect(
      formatSearchResultsLines(
        {
          query: "systems",
          types: ["track"],
          tracks: { items: [], total: 5, limit: 10, offset: 20 },
        },
        "text",
      ),
    ).toEqual(["No tracks on this page (total=5, offset=20, limit=10)"]);

    expect(
      formatSearchResultsLines(
        {
          query: "nothing",
          types: ["track"],
          tracks: { items: [], total: 0, limit: 10, offset: 0 },
        },
        "text",
      ),
    ).toEqual(["No results found"]);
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
        null,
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
        null,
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
        "1. Whenever You Need Somebody - Rick Astley (album, 1987-11-16, 10 tracks) [id=4aawyAB9vmqN3uQ7FjRGTy]",
      ]);
    }
  });

  it("includes album artists on compilation and multi-artist artist albums in --text mode (CL-4, D1, I1)", () => {
    expect(
      formatArtistAlbumsLines(
        {
          items: [
            {
              id: "1compAlbumId0000000001",
              uri: "spotify:album:1compAlbumId0000000001",
              name: "80s Synth Hits",
              artists: ["Various Artists"],
              album_type: "compilation",
              release_date: "1995-05-01",
              total_tracks: 20,
            },
            {
              id: "2emptyArtistId00000002",
              uri: "spotify:album:2emptyArtistId00000002",
              name: "Untitled Archive",
              artists: [],
              album_type: "compilation",
              release_date: "1996-01-01",
              total_tracks: 5,
            },
          ],
          total: 2,
          limit: 20,
          offset: 0,
        },
        "text",
      ),
    ).toEqual([
      "Artist albums (1-2 of 2):",
      "1. 80s Synth Hits - Various Artists (compilation, 1995-05-01, 20 tracks) [id=1compAlbumId0000000001]",
      "2. Untitled Archive (compilation, 1996-01-01, 5 tracks) [id=2emptyArtistId00000002]",
    ]);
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

describe("Slice 02: shows, episodes, audiobooks, and chapters (CL-5..CL-7, CL-12, D2, D10)", () => {
  it("normalizes and formats show, show episodes, episode, audiobook, and audiobook chapters with null-slot safety", () => {
    const show = parseShow(
      {
        id: "4rOoJ6Egrf8K2IrywzwOMk",
        uri: "spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
        name: "Systems Podcast",
        publisher: "Systems Media",
        description: "Deep dives into distributed systems",
        total_episodes: 10,
        explicit: false,
      },
      [
        {
          query: "Systems Podcast",
          match: { type: "show", id: "4rOoJ6Egrf8K2IrywzwOMk", name: "Systems Podcast", publisher: "Systems Media" },
        },
      ],
    );
    expect(show.ok).toBe(true);
    if (show.ok) {
      expect(formatShowLines(show.value, "text")).toEqual([
        "Systems Podcast - Systems Media",
        "Episodes: 10 | Explicit: no",
        "Description: Deep dives into distributed systems",
        "URI: spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
        'Searched: "Systems Podcast" -> Systems Podcast (4rOoJ6Egrf8K2IrywzwOMk)',
      ]);
    }

    const episodes = parseShowEpisodes({
      items: [
        null,
        {
          id: "512ojhOuo1ktJprKbVcKyQ",
          uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
          name: "Episode 1: Distributed Systems",
          description: "Consensus protocols explained",
          duration_ms: 1800000,
          release_date: "2026-01-10",
          explicit: false,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(episodes.ok).toBe(true);
    if (episodes.ok) {
      expect(episodes.value.items).toHaveLength(1);
      expect(formatShowEpisodesLines(episodes.value, "text")).toEqual([
        "Show episodes (1-1 of 1):",
        "1. Episode 1: Distributed Systems (2026-01-10, 30:00) [id=512ojhOuo1ktJprKbVcKyQ]",
      ]);
    }

    const episode = parseEpisode({
      id: "512ojhOuo1ktJprKbVcKyQ",
      uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      name: "Episode 1: Distributed Systems",
      show: { name: "Systems Podcast" },
      description: "Consensus protocols explained",
      duration_ms: 1800000,
      release_date: "2026-01-10",
      explicit: false,
    });
    expect(episode.ok).toBe(true);
    if (episode.ok) {
      expect(formatEpisodeLines(episode.value, "text")).toEqual([
        "Episode 1: Distributed Systems - Systems Podcast",
        "Released: 2026-01-10 | Duration: 30:00 | Explicit: no",
        "Description: Consensus protocols explained",
        "URI: spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      ]);
    }

    const audiobook = parseAudiobook({
      id: "7iHfbu1YPACw6oZPAFJtqe",
      uri: "spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe",
      name: "Designing Data-Intensive Applications",
      authors: [{ name: "Martin Kleppmann" }],
      narrators: [{ name: "Alex Reader" }],
      publisher: "O'Reilly Media",
      description: "Reliable, scalable, and maintainable systems",
      total_chapters: 12,
      explicit: false,
    });
    expect(audiobook.ok).toBe(true);
    if (audiobook.ok) {
      expect(formatAudiobookLines(audiobook.value, "text")).toEqual([
        "Designing Data-Intensive Applications - Martin Kleppmann",
        "Narrators: Alex Reader | Publisher: O'Reilly Media",
        "Chapters: 12 | Explicit: no",
        "Description: Reliable, scalable, and maintainable systems",
        "URI: spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe",
      ]);
    }

    const chapters = parseAudiobookChapters({
      items: [
        null,
        {
          id: "0D5wENdkdwbqlrHoaJ9g29",
          uri: "spotify:chapter:0D5wENdkdwbqlrHoaJ9g29",
          name: "Chapter 1: Reliable, Scalable, and Maintainable Applications",
          chapter_number: 1,
          description: "Overview",
          duration_ms: 2700000,
          release_date: "2017-03-16",
          explicit: false,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(chapters.ok).toBe(true);
    if (chapters.ok) {
      expect(chapters.value.items).toHaveLength(1);
      expect(formatAudiobookChaptersLines(chapters.value, "text")).toEqual([
        "Audiobook chapters (1-1 of 1):",
        "1. Chapter 1: Reliable, Scalable, and Maintainable Applications (45:00) [id=0D5wENdkdwbqlrHoaJ9g29]",
      ]);
    }
  });

  it("rejects malformed show, episode, audiobook, and chapter payloads with API_ERROR", () => {
    expect(parseShow({ broken: true }).ok).toBe(false);
    expect(parseShowEpisodes({ broken: true }).ok).toBe(false);
    expect(parseEpisode({ broken: true }).ok).toBe(false);
    expect(parseAudiobook({ broken: true }).ok).toBe(false);
    expect(parseAudiobookChapters({ broken: true }).ok).toBe(false);
  });
});

describe("Slice 03: library saved lists, followed artists, and 40-URI mutations (CL-8, CL-9, CL-12, D43, I5)", () => {
  it("validates following cursor pagination, batch lines, library inputs, deduplication, and 40-URI chunking", () => {
    expect(validateFollowingPagination({ limit: "20", after: "0gxyHStUsqpMadRV0Di1Qt" })).toEqual({
      ok: true,
      value: { limit: 20, after: "0gxyHStUsqpMadRV0Di1Qt" },
    });
    expect(validateFollowingPagination({ after: "   " })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--after cannot be empty" },
    });

    expect(parseCatalogBatchLines("# comment\n\n  spotify:track:4cOdK2wGLETKBW3PvgPWqT \n")).toEqual([
      "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
    ]);

    expect(
      validateLibraryInputs(
        ["spotify:track:4cOdK2wGLETKBW3PvgPWqT", "4cOdK2wGLETKBW3PvgPWqT", "Never Gonna Give You Up"],
        "track",
        "Usage: spotify track save",
      ),
    ).toEqual({
      ok: true,
      value: [
        { kind: "id", id: "4cOdK2wGLETKBW3PvgPWqT", uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" },
        { kind: "id", id: "4cOdK2wGLETKBW3PvgPWqT", uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" },
        { kind: "query", query: "Never Gonna Give You Up" },
      ],
    });
    expect(validateLibraryInputs([], "track", "Usage: spotify track save")).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Usage: spotify track save" },
    });
    expect(
      validateLibraryInputs(["spotify:album:4aawyAB9vmqN3uQ7FjRGTy"], "track", "Usage: spotify track save"),
    ).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "Expected a track URI, got album" },
    });

    const deduped = dedupeLibraryItems([
      { type: "track", id: "a", uri: "spotify:track:a" },
      {
        type: "track",
        id: "a",
        uri: "spotify:track:a",
        summary: { type: "track", id: "a", name: "Song A", artist: "Art", album: "Alb" },
      },
      { type: "track", id: "b", uri: "spotify:track:b" },
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped[0]?.summary?.name).toBe("Song A");

    const uris = Array.from({ length: 45 }, (_, index) => `spotify:track:id${index}`);
    const chunks = chunkLibraryUris(uris);
    expect(chunks.map((chunk) => chunk.length)).toEqual([40, 5]);
  });

  it("parses and formats saved tracks, albums, shows, episodes, audiobooks, followed artists, and mutations", () => {
    const savedTracks = parseSavedTracks({
      items: [
        null,
        {
          added_at: "2026-01-05T08:45:00Z",
          track: {
            id: "4cOdK2wGLETKBW3PvgPWqT",
            uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
            name: "Never Gonna Give You Up",
            artists: [{ name: "Rick Astley" }],
            album: { name: "Whenever You Need Somebody" },
            duration_ms: 213573,
            explicit: false,
          },
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(savedTracks.ok).toBe(true);
    if (savedTracks.ok) {
      expect(formatSavedTracksLines(savedTracks.value, "text")).toEqual([
        "Saved tracks (1-1 of 1):",
        "1. Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody, 3:34) [added=2026-01-05T08:45:00Z] [id=4cOdK2wGLETKBW3PvgPWqT]",
      ]);
    }

    const savedAlbums = parseSavedAlbums({
      items: [
        {
          added_at: "2026-01-05T08:45:00Z",
          album: {
            id: "4aawyAB9vmqN3uQ7FjRGTy",
            uri: "spotify:album:4aawyAB9vmqN3uQ7FjRGTy",
            name: "Whenever You Need Somebody",
            artists: [{ name: "Rick Astley" }],
            album_type: "album",
            release_date: "1987-11-16",
            total_tracks: 10,
          },
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(savedAlbums.ok).toBe(true);
    if (savedAlbums.ok) {
      expect(formatSavedAlbumsLines(savedAlbums.value, "text")[1]).toContain("[added=2026-01-05T08:45:00Z]");
    }

    const savedShows = parseSavedShows({
      items: [
        {
          added_at: "2026-01-05T08:45:00Z",
          show: {
            id: "4rOoJ6Egrf8K2IrywzwOMk",
            uri: "spotify:show:4rOoJ6Egrf8K2IrywzwOMk",
            name: "Systems Podcast",
            publisher: "Systems Media",
            total_episodes: 10,
          },
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(savedShows.ok).toBe(true);
    if (savedShows.ok) {
      expect(formatSavedShowsLines(savedShows.value, "text")[1]).toContain("Systems Podcast - Systems Media");
    }

    const savedEpisodes = parseSavedEpisodes({
      items: [
        {
          added_at: "2026-01-05T08:45:00Z",
          episode: {
            id: "512ojhOuo1ktJprKbVcKyQ",
            uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
            name: "Episode 1: Distributed Systems",
            show: { name: "Systems Podcast" },
            duration_ms: 1800000,
            release_date: "2026-01-10",
          },
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(savedEpisodes.ok).toBe(true);
    if (savedEpisodes.ok) {
      expect(formatSavedEpisodesLines(savedEpisodes.value, "text")[1]).toContain("Episode 1: Distributed Systems");
    }

    const savedAudiobooks = parseSavedAudiobooks({
      items: [
        {
          id: "7iHfbu1YPACw6oZPAFJtqe",
          uri: "spotify:audiobook:7iHfbu1YPACw6oZPAFJtqe",
          name: "Designing Data-Intensive Applications",
          authors: [{ name: "Martin Kleppmann" }],
          total_chapters: 12,
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(savedAudiobooks.ok).toBe(true);
    if (savedAudiobooks.ok) {
      expect(formatSavedAudiobooksLines(savedAudiobooks.value, "text")[1]).toContain(
        "Designing Data-Intensive Applications - Martin Kleppmann",
      );
    }

    const following = parseFollowedArtists({
      artists: {
        items: [
          {
            id: "0gxyHStUsqpMadRV0Di1Qt",
            uri: "spotify:artist:0gxyHStUsqpMadRV0Di1Qt",
            name: "Rick Astley",
            genres: ["pop", "synth-pop"],
            followers: { total: 5100000 },
          },
        ],
        total: 2,
        limit: 1,
        cursors: { after: "0gxyHStUsqpMadRV0Di1Qt" },
      },
    });
    expect(following.ok).toBe(true);
    if (following.ok) {
      expect(formatFollowedArtistsLines(following.value, "text")).toEqual([
        "Followed artists (1 of 2, next_after=0gxyHStUsqpMadRV0Di1Qt):",
        "1. Rick Astley (genres=pop, synth-pop, followers=5100000) [id=0gxyHStUsqpMadRV0Di1Qt]",
      ]);
    }

    expect(
      formatLibraryMutationLines(
        {
          status: "followed",
          uris: ["spotify:artist:0gxyHStUsqpMadRV0Di1Qt"],
          ids: ["0gxyHStUsqpMadRV0Di1Qt"],
          items: [{ type: "artist", id: "0gxyHStUsqpMadRV0Di1Qt", name: "Rick Astley" }],
        },
        "text",
      ),
    ).toEqual(["Followed (1 artists):", "1. Rick Astley"]);
  });

  it("preserves total, limit, and cursor metadata for empty followed artists cursor pages when total > 0 (CL-8, D1, I1)", () => {
    expect(formatFollowedArtistsLines({ items: [], total: 0, limit: 20 }, "text")).toEqual(["No followed artists"]);
    expect(formatFollowedArtistsLines({ items: [], total: 2, limit: 20 }, "text")).toEqual([
      "No followed artists on this page (total=2, limit=20)",
    ]);
    expect(
      formatFollowedArtistsLines({ items: [], total: 2, limit: 1, after: "0gxyHStUsqpMadRV0Di1Qt" }, "text"),
    ).toEqual(["No followed artists on this page (total=2, limit=1, next_after=0gxyHStUsqpMadRV0Di1Qt)"]);
  });

  it("rejects malformed saved and following payloads with API_ERROR", () => {
    expect(parseSavedTracks({ broken: true }).ok).toBe(false);
    expect(parseSavedAlbums({ broken: true }).ok).toBe(false);
    expect(parseSavedShows({ broken: true }).ok).toBe(false);
    expect(parseSavedEpisodes({ broken: true }).ok).toBe(false);
    expect(parseSavedAudiobooks({ broken: true }).ok).toBe(false);
    expect(parseFollowedArtists({ broken: true }).ok).toBe(false);
  });

  it("rejects saved wrapper entries missing the expected entity key with API_ERROR while dropping explicit null slots (CL-12, D5, I2)", () => {
    const missingKey = { items: [{ added_at: "2026-01-05T08:45:00Z" }], total: 1, limit: 20, offset: 0 };
    expect(parseSavedTracks(missingKey)).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid saved tracks response from Spotify" },
    });
    expect(parseSavedAlbums(missingKey)).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid saved albums response from Spotify" },
    });
    expect(parseSavedShows(missingKey)).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid saved shows response from Spotify" },
    });
    expect(parseSavedEpisodes(missingKey)).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid saved episodes response from Spotify" },
    });

    const explicitNull = {
      items: [{ added_at: "2026-01-05T08:45:00Z", track: null }],
      total: 1,
      limit: 20,
      offset: 0,
    };
    expect(parseSavedTracks(explicitNull)).toEqual({
      ok: true,
      value: { items: [], total: 1, limit: 20, offset: 0 },
    });
  });

  it("skips Spotify unavailable null-field entity stubs in saved pages and show episodes while still rejecting malformed payloads (CL-5, CL-8, CL-12, D5, I2)", () => {
    const unavailableEpisodeStub = {
      description: null,
      duration_ms: null,
      explicit: false,
      external_urls: {},
      href: "https://api.spotify.com/v1/episodes/null",
      html_description: null,
      id: null,
      images: [],
      is_externally_hosted: null,
      language: null,
      languages: [],
      name: null,
      release_date: "1970-01-01",
      release_date_precision: "day",
      resume_point: {},
      show: { id: null, name: null, description: null, uri: null, type: "show" },
      type: "episode",
      uri: null,
    };
    const validEpisode = {
      id: "512ojhOuo1ktJprKbVcKyQ",
      uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
      name: "Episode 1: Distributed Systems",
      description: "Notes",
      duration_ms: 1800000,
      release_date: "2026-01-01",
      explicit: false,
      show: { id: "4rOoJ6Egrf8K2IrywzwOMk", name: "Systems Podcast" },
    };

    const savedEpisodes = parseSavedEpisodes({
      items: [
        { added_at: "2026-01-05T08:45:00Z", episode: validEpisode },
        { added_at: "2026-01-04T08:45:00Z", episode: unavailableEpisodeStub },
      ],
      total: 2,
      limit: 20,
      offset: 0,
    });
    expect(savedEpisodes).toEqual({
      ok: true,
      value: {
        items: [
          {
            added_at: "2026-01-05T08:45:00Z",
            item: {
              id: "512ojhOuo1ktJprKbVcKyQ",
              uri: "spotify:episode:512ojhOuo1ktJprKbVcKyQ",
              name: "Episode 1: Distributed Systems",
              show: "Systems Podcast",
              description: "Notes",
              duration_ms: 1800000,
              release_date: "2026-01-01",
              explicit: false,
            },
          },
        ],
        total: 2,
        limit: 20,
        offset: 0,
      },
    });

    const showEpisodes = parseShowEpisodes({
      items: [validEpisode, unavailableEpisodeStub],
      total: 2,
      limit: 20,
      offset: 0,
    });
    expect(showEpisodes.ok).toBe(true);
    if (showEpisodes.ok) {
      expect(showEpisodes.value.items).toHaveLength(1);
      expect(showEpisodes.value.items[0]?.id).toBe("512ojhOuo1ktJprKbVcKyQ");
    }

    const savedAudiobooks = parseSavedAudiobooks({
      items: [{ id: null, uri: null, name: null, type: "audiobook" }],
      total: 1,
      limit: 20,
      offset: 0,
    });
    expect(savedAudiobooks).toEqual({
      ok: true,
      value: { items: [], total: 1, limit: 20, offset: 0 },
    });

    // Wrong-type or partial null objects remain rejected as malformed API responses.
    expect(
      parseSavedEpisodes({
        items: [{ added_at: "2026-01-04T08:45:00Z", episode: { id: null, uri: null, name: null, type: "track" } }],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid saved episodes response from Spotify" },
    });
    expect(
      parseSavedEpisodes({
        items: [{ added_at: "2026-01-04T08:45:00Z", episode: { id: null } }],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ).toEqual({
      ok: false,
      error: { exitCode: 3, code: "API_ERROR", message: "Invalid saved episodes response from Spotify" },
    });
  });
});

describe("Slice 04: user profile, top items, audio features, and recommendations (CL-10, CL-11, CL-12, D3, D6, D13)", () => {
  it("validates user top inputs with shorthand --time-range normalization and recommendations seeds", () => {
    expect(validateTopInput({ type: "tracks", timeRange: "short", limit: "10", offset: "0" })).toEqual({
      ok: true,
      value: { type: "tracks", timeRange: "short_term", limit: 10, offset: 0 },
    });
    expect(validateTopInput({ type: "artists", timeRange: "medium" })).toEqual({
      ok: true,
      value: { type: "artists", timeRange: "medium_term" },
    });
    expect(validateTopInput({ type: "artists", timeRange: "long_term" })).toEqual({
      ok: true,
      value: { type: "artists", timeRange: "long_term" },
    });
    expect(validateTopInput({ type: "albums" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: "Usage: spotify user top <artists|tracks> [--time-range short|medium|long] [--limit N] [--offset N]",
      },
    });
    expect(validateTopInput({ type: "tracks", timeRange: "yearly" })).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message: 'Invalid --time-range "yearly". Must be short, medium, long, short_term, medium_term, or long_term',
      },
    });

    expect(validateRecommendationsInput({ seedTracks: "id1, id2", seedGenres: "pop", limit: "25" })).toEqual({
      ok: true,
      value: { seedTracks: ["id1", "id2"], seedGenres: ["pop"], limit: 25 },
    });
    expect(validateRecommendationsInput({})).toEqual({
      ok: false,
      error: {
        exitCode: 1,
        code: "INVALID_ARGUMENT",
        message:
          "Usage: spotify track recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>]",
      },
    });
    expect(validateRecommendationsInput({ seedGenres: "pop", limit: "101" })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 100" },
    });
  });

  it("parses and formats user profile, top items, audio features, and recommendations with full parity", () => {
    const profile = parseUserProfile({
      id: "jane_listener",
      uri: "spotify:user:jane_listener",
      display_name: "Jane Listener",
      email: "jane@example.com",
      country: "US",
      product: "premium",
      followers: { total: 42 },
    });
    expect(profile.ok).toBe(true);
    if (profile.ok) {
      expect(formatUserProfileLines(profile.value, "text")).toEqual([
        "Jane Listener (id=jane_listener)",
        "Product: premium | Country: US | Followers: 42",
        "Email: jane@example.com",
        "URI: spotify:user:jane_listener",
      ]);
    }

    const topTracks = parseTopItems(
      {
        items: [
          null,
          {
            id: "4cOdK2wGLETKBW3PvgPWqT",
            uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
            name: "Never Gonna Give You Up",
            artists: [{ name: "Rick Astley" }],
            album: { name: "Whenever You Need Somebody" },
            duration_ms: 213573,
            explicit: false,
          },
        ],
        total: 1,
        limit: 5,
        offset: 0,
      },
      "tracks",
    );
    expect(topTracks.ok).toBe(true);
    if (topTracks.ok) {
      expect(formatTopItemsLines(topTracks.value, "text")).toEqual([
        "Top tracks (1-1 of 1):",
        "1. Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody, 3:34) [id=4cOdK2wGLETKBW3PvgPWqT]",
      ]);
    }

    const features = parseAudioFeatures({
      id: "4cOdK2wGLETKBW3PvgPWqT",
      uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
      danceability: 0.72,
      energy: 0.94,
      valence: 0.91,
      tempo: 113.3,
      loudness: -11.9,
      key: 1,
      mode: 1,
      acousticness: 0.12,
      instrumentalness: 0,
      liveness: 0.15,
      speechiness: 0.04,
      duration_ms: 213573,
      time_signature: 4,
    });
    expect(features.ok).toBe(true);
    if (features.ok) {
      expect(formatAudioFeaturesLines(features.value, "text")).toEqual([
        "Audio features (id=4cOdK2wGLETKBW3PvgPWqT):",
        "Tempo: 113.3 BPM | Key: 1 | Mode: 1 | Time signature: 4 | Duration: 3:34",
        "Danceability: 0.72 | Energy: 0.94 | Valence: 0.91 | Loudness: -11.9 dB",
        "Acousticness: 0.12 | Instrumentalness: 0.00 | Liveness: 0.15 | Speechiness: 0.04",
        "URI: spotify:track:4cOdK2wGLETKBW3PvgPWqT",
      ]);
    }

    const recs = parseRecommendations({
      tracks: [
        null,
        {
          id: "4cOdK2wGLETKBW3PvgPWqT",
          uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT",
          name: "Never Gonna Give You Up",
          artists: [{ name: "Rick Astley" }],
          album: { name: "Whenever You Need Somebody" },
          duration_ms: 213573,
          explicit: false,
        },
      ],
    });
    expect(recs.ok).toBe(true);
    if (recs.ok) {
      expect(formatRecommendationsLines(recs.value, "text")).toEqual([
        "Recommendations (1 tracks):",
        "1. Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody, 3:34) [id=4cOdK2wGLETKBW3PvgPWqT]",
      ]);
    }
  });

  it("rejects malformed user profile, top items, audio features, and recommendations payloads with API_ERROR", () => {
    expect(parseUserProfile({ broken: true }).ok).toBe(false);
    expect(parseTopItems({ broken: true }, "tracks").ok).toBe(false);
    expect(parseAudioFeatures({ broken: true }).ok).toBe(false);
    expect(parseRecommendations({ broken: true }).ok).toBe(false);
  });

  it("rejects whitespace-padded integers in catalog pagination (D13, I7)", () => {
    expect(validateCatalogPagination({ limit: " 10 " })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--limit must be an integer between 1 and 50" },
    });
    expect(validateCatalogPagination({ offset: " 0 " })).toEqual({
      ok: false,
      error: { exitCode: 1, code: "INVALID_ARGUMENT", message: "--offset must be a non-negative integer" },
    });
  });

  it("deduplicates repeated seed tokens in track recommendations preserving first-seen order (D13)", () => {
    expect(
      validateRecommendationsInput({
        seedTracks: "t1, t2, t1",
        seedArtists: "a1, a1",
        seedGenres: "pop, rock, pop",
      }),
    ).toEqual({
      ok: true,
      value: {
        seedTracks: ["t1", "t2"],
        seedArtists: ["a1"],
        seedGenres: ["pop", "rock"],
      },
    });
  });
});
