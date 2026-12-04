import { describe, expect, test } from "bun:test";
import {
  formatAlbum,
  formatAlbumRemove,
  formatAlbumSave,
  formatAlbumTracks,
  formatArtist,
  formatArtistAlbums,
  formatAudiobook,
  formatAudiobookChapters,
  formatAudioFeatures,
  formatAuthStatus,
  formatCommandHelp,
  formatDevices,
  formatEpisode,
  formatFollow,
  formatFollowing,
  formatHelp,
  formatLibraryMutation,
  formatLogin,
  formatLogout,
  formatMe,
  formatNext,
  formatNow,
  formatPause,
  formatPlay,
  formatPlaybackState,
  formatPlaylist,
  formatPlaylistAdd,
  formatPlaylistCreate,
  formatPlaylistItems,
  formatPlaylistRemove,
  formatPlaylistReplace,
  formatPlaylists,
  formatPrev,
  formatQueue,
  formatQueueAdd,
  formatRecent,
  formatRecommendations,
  formatRepeat,
  formatSavedAlbums,
  formatSavedAudiobooks,
  formatSavedEpisodes,
  formatSavedShows,
  formatSavedTracks,
  formatSearch,
  formatSeek,
  formatShow,
  formatShowEpisodes,
  formatShuffle,
  formatTop,
  formatTrack,
  formatTrackRemove,
  formatTrackSave,
  formatTransfer,
  formatUnfollow,
  formatVersion,
  formatVolume,
} from "./formatters.js";
import { fixtures } from "./test/fixtures/index.js";

// ── Player ──

describe("formatNow", () => {
  test("formats currently playing track", () => {
    expect(formatNow(fixtures.currentlyPlaying)).toBe("Now playing: Thunderstruck - AC/DC");
  });

  test("shows not playing when status is not_playing", () => {
    expect(formatNow({ status: "not_playing" })).toBe("Not playing");
  });

  test("shows not playing for null", () => {
    expect(formatNow(null)).toBe("Not playing");
  });

  test("shows not playing when item is missing", () => {
    expect(formatNow({ is_playing: false })).toBe("Not playing");
  });
});

describe("formatPlay", () => {
  test("formats playing status", () => {
    expect(formatPlay({ status: "playing" })).toBe("Playing");
  });
});

describe("formatPause", () => {
  test("returns paused", () => {
    expect(formatPause()).toBe("Paused");
  });
});

describe("formatNext", () => {
  test("returns skipped to next", () => {
    expect(formatNext()).toBe("Skipped to next");
  });
});

describe("formatPrev", () => {
  test("returns skipped to previous", () => {
    expect(formatPrev()).toBe("Skipped to previous");
  });
});

describe("formatSeek", () => {
  test("formats seek position", () => {
    expect(formatSeek({ status: "seeked", position_ms: 45000 })).toBe("Seeked to 45000ms");
  });
});

describe("formatVolume", () => {
  test("formats volume level", () => {
    expect(formatVolume({ status: "volume_set", volume: 75 })).toBe("Volume set to 75");
  });
});

describe("formatShuffle", () => {
  test("formats shuffle on", () => {
    expect(formatShuffle({ status: "shuffle_set", shuffle: true })).toBe("Shuffle on");
  });

  test("formats shuffle off", () => {
    expect(formatShuffle({ status: "shuffle_set", shuffle: false })).toBe("Shuffle off");
  });
});

describe("formatRepeat", () => {
  test("formats repeat off", () => {
    expect(formatRepeat({ status: "repeat_set", repeat: "off" })).toBe("Repeat off");
  });

  test("formats repeat track", () => {
    expect(formatRepeat({ status: "repeat_set", repeat: "track" })).toBe("Repeat track");
  });

  test("formats repeat context", () => {
    expect(formatRepeat({ status: "repeat_set", repeat: "context" })).toBe("Repeat context");
  });
});

describe("formatQueue", () => {
  test("shows empty queue", () => {
    expect(formatQueue(fixtures.queue)).toBe("Queue is empty");
  });

  test("shows currently playing and queue items", () => {
    const data = {
      currently_playing: { name: "Song A", artists: [{ name: "Artist A" }] },
      queue: [
        { name: "Song B", artists: [{ name: "Artist B" }] },
        { name: "Song C", artists: [{ name: "Artist C" }] },
      ],
    };
    const result = formatQueue(data);
    expect(result).toContain("Now playing: Song A - Artist A");
    expect(result).toContain("Queue:");
    expect(result).toContain("1. Song B - Artist B");
    expect(result).toContain("2. Song C - Artist C");
  });

  test("shows queue is empty when playing but queue is empty", () => {
    const data = {
      currently_playing: { name: "Song A", artists: [{ name: "Artist A" }] },
      queue: [],
    };
    const result = formatQueue(data);
    expect(result).toContain("Now playing: Song A - Artist A");
    expect(result).toContain("Queue is empty");
  });

  test("handles null data", () => {
    expect(formatQueue(null)).toBe("(empty queue)");
  });

  test("formats normalized queue with tracks and episodes", () => {
    const result = formatQueue({
      currently_playing: {
        type: "track",
        id: "t1",
        uri: "spotify:track:t1",
        name: "Thunderstruck",
        artists: ["AC/DC"],
        album: "The Razors Edge",
        duration_ms: 292333,
      },
      queue: [
        {
          type: "episode",
          id: "e1",
          uri: "spotify:episode:e1",
          name: "How Sound Works",
          show: "Science Show",
          duration_ms: 1800000,
        },
      ],
    });
    expect(result).toBe(
      [
        "Now playing: Thunderstruck - AC/DC (The Razors Edge)",
        "Queue:",
        "1. [episode] How Sound Works - Science Show",
      ].join("\n"),
    );
  });

  test("formats raw Spotify TrackObject and EpisodeObject payloads without [object Object]", () => {
    const rawTracks = formatQueue({
      currently_playing: fixtures.track,
      queue: [fixtures.track],
    });
    expect(rawTracks).not.toContain("[object Object]");
    expect(rawTracks).toBe("Now playing: Thunderstruck - AC/DC\nQueue:\n1. Thunderstruck - AC/DC");

    const rawEpisodes = formatQueue({
      currently_playing: {
        type: "episode",
        id: "e1",
        uri: "spotify:episode:e1",
        name: "Ep 1",
        show: { name: "Science Show" },
        duration_ms: 120000,
      },
      queue: [
        {
          type: "episode",
          id: "e2",
          uri: "spotify:episode:e2",
          name: "Ep 2",
          show: { name: "Science Show" },
          duration_ms: 180000,
        },
      ],
    });
    expect(rawEpisodes).not.toContain("[object Object]");
    expect(rawEpisodes).toBe("Now playing: Ep 1 - Science Show\nQueue:\n1. Ep 2 - Science Show");
  });

  test("falls back cleanly when a later queue item is raw Spotify TrackObject", () => {
    const result = formatQueue({
      currently_playing: null,
      queue: [
        {
          type: "track",
          id: "t1",
          uri: "spotify:track:t1",
          name: "Song A",
          artists: ["Artist A"],
          album: "Album A",
          duration_ms: 1000,
        },
        fixtures.track,
      ],
    });
    expect(result).not.toContain("[object Object]");
    expect(result).toBe("Queue:\n1. Song A - Artist A\n2. Thunderstruck - AC/DC");
  });
});

describe("formatPlaybackState", () => {
  test("formats active playback state with full parity (D1, D28, I1)", () => {
    const out = formatPlaybackState({
      status: "playing",
      is_playing: true,
      currently_playing_type: "track",
      progress_ms: 42000,
      item: {
        type: "track",
        id: "t1",
        uri: "spotify:track:t1",
        name: "Thunderstruck",
        artists: ["AC/DC"],
        album: "The Razors Edge",
        duration_ms: 292000,
      },
      device: {
        id: "dev_1",
        name: "MacBook Pro",
        type: "Computer",
        is_active: true,
        is_restricted: false,
        volume_percent: 75,
      },
      shuffle_state: false,
      repeat_state: "off",
    });
    expect(out).toBe(
      [
        "Playing: Thunderstruck - AC/DC (The Razors Edge)",
        "Progress: 42000 / 292000 ms",
        "Device: MacBook Pro (Computer, id=dev_1, volume=75%, active)",
        "Shuffle: off | Repeat: off",
      ].join("\n"),
    );
  });

  test("formats idle state", () => {
    expect(formatPlaybackState({ status: "not_playing" })).toBe("Not playing");
  });
});

describe("formatQueueAdd", () => {
  test("formats with normalized resolved items", () => {
    const data = {
      status: "added_to_queue",
      uri: "spotify:track:abc",
      items: [{ type: "track", id: "abc", name: "Thunderstruck", artist: "AC/DC", album: "The Razors Edge" }],
    };
    expect(formatQueueAdd(data)).toBe("Added to queue: Thunderstruck - AC/DC (The Razors Edge) (spotify:track:abc)");
  });

  test("falls back to URI when no items", () => {
    const data = { status: "added_to_queue", uri: "spotify:track:abc" };
    expect(formatQueueAdd(data)).toBe("Added to queue: spotify:track:abc");
  });
});

describe("formatDevices", () => {
  test("formats device list with full parity (id, volume, active/restricted)", () => {
    const result = formatDevices({
      devices: [
        {
          id: "dev_1",
          name: "Test MacBook",
          type: "Computer",
          is_active: false,
          is_restricted: false,
          volume_percent: 50,
        },
      ],
    });
    expect(result).toBe("1. Test MacBook (Computer, id=dev_1, volume=50%)");
  });

  test("marks active and restricted devices", () => {
    const data = {
      devices: [
        { id: "dev_2", name: "Speaker", type: "Speaker", is_active: true, is_restricted: true, volume_percent: null },
      ],
    };
    expect(formatDevices(data)).toBe("1. Speaker (Speaker, id=dev_2, volume=n/a, active, restricted)");
  });

  test("handles no devices", () => {
    expect(formatDevices({ devices: [] })).toBe("No devices");
  });
});

describe("formatTransfer", () => {
  test("formats transfer with and without play flag", () => {
    expect(formatTransfer({ status: "transferred", device_id: "dev123" })).toBe("Transferred playback to dev123");
    expect(formatTransfer({ status: "transferred", device_id: "dev123", play: false })).toBe(
      "Transferred playback to dev123 (play=false)",
    );
  });
});

describe("formatRecent", () => {
  test("formats recently played tracks preserving played_at (D1, I1)", () => {
    const result = formatRecent({
      items: [
        {
          played_at: "2026-01-05T08:45:00.000Z",
          track: {
            type: "track",
            id: "t1",
            uri: "spotify:track:t1",
            name: "Never Gonna Give You Up",
            artists: ["Rick Astley"],
            album: "Whenever You Need Somebody",
            duration_ms: 213573,
          },
        },
      ],
    });
    expect(result).toBe(
      "1. Never Gonna Give You Up - Rick Astley (Whenever You Need Somebody) [played_at=2026-01-05T08:45:00.000Z]",
    );
  });

  test("handles empty recent", () => {
    expect(formatRecent({ items: [] })).toBe("No recent tracks");
  });

  test("formats raw Spotify recentlyPlayed payload without [object Object]", () => {
    const result = formatRecent(fixtures.recentlyPlayed);
    expect(result).not.toContain("[object Object]");
    expect(result).toBe("1. Never Gonna Give You Up - Rick Astley");
  });

  test("falls back cleanly when a later recent item contains a raw Spotify TrackObject", () => {
    const result = formatRecent({
      items: [
        {
          played_at: "2026-01-05T08:45:00.000Z",
          track: {
            type: "track",
            id: "t1",
            uri: "spotify:track:t1",
            name: "Song A",
            artists: ["Artist A"],
            album: "Album A",
            duration_ms: 1000,
          },
        },
        {
          played_at: "2026-01-05T08:40:00.000Z",
          track: fixtures.track,
        },
      ],
    });
    expect(result).not.toContain("[object Object]");
    expect(result).toBe("1. Song A - Artist A\n2. Thunderstruck - AC/DC");
  });
});

// ── Search ──

describe("formatSearch", () => {
  test("formats search results with tracks", () => {
    const result = formatSearch(fixtures.searchTracks);
    expect(result).toContain("Tracks:");
    expect(result).toContain("1. Thunderstruck - AC/DC (track)");
  });

  test("handles no results", () => {
    expect(formatSearch({ tracks: { items: [] } })).toBe("No results");
  });

  test("handles null data", () => {
    expect(formatSearch(null)).toBe("No results");
  });

  test("formats multiple result types", () => {
    const data = {
      tracks: { items: [{ name: "Song", artists: [{ name: "Artist" }], type: "track" }] },
      albums: { items: [{ name: "Album", artists: [{ name: "Artist" }], type: "album" }] },
    };
    const result = formatSearch(data);
    expect(result).toContain("Tracks:");
    expect(result).toContain("Albums:");
  });
});

// ── Albums ──

describe("formatAlbum", () => {
  test("formats album details", () => {
    const result = formatAlbum(fixtures.album);
    expect(result).toBe("Album: The Razors Edge by AC/DC (1990)\n12 tracks");
  });

  test("handles album without release date", () => {
    const result = formatAlbum({ name: "Test", artists: [{ name: "Art" }] });
    expect(result).toBe("Album: Test by Art");
  });
});

describe("formatAlbumTracks", () => {
  test("formats album track list", () => {
    const result = formatAlbumTracks(fixtures.albumTracks);
    expect(result).toContain("1. Thunderstruck - AC/DC");
    expect(result).toContain("2. Fire Your Guns - AC/DC");
  });

  test("handles empty tracks", () => {
    expect(formatAlbumTracks({ items: [] })).toBe("No tracks");
  });
});

describe("formatSavedAlbums", () => {
  test("handles empty saved albums", () => {
    expect(formatSavedAlbums({ items: [] })).toBe("No saved albums");
  });

  test("formats saved album entries", () => {
    const data = {
      items: [{ album: { name: "The Razors Edge", artists: [{ name: "AC/DC" }] } }],
    };
    expect(formatSavedAlbums(data)).toBe("1. The Razors Edge - AC/DC");
  });
});

describe("formatAlbumSave", () => {
  test("formats with item names", () => {
    const data = { status: "saved", ids: ["id1"], items: [{ name: "Album", artists: [{ name: "Artist" }] }] };
    expect(formatAlbumSave(data)).toBe("Saved: Album - Artist");
  });

  test("falls back to IDs", () => {
    const data = { status: "saved", ids: ["id1", "id2"] };
    expect(formatAlbumSave(data)).toBe("Saved: id1, id2");
  });
});

describe("formatAlbumRemove", () => {
  test("formats removal", () => {
    const data = { status: "removed", ids: ["id1"] };
    expect(formatAlbumRemove(data)).toBe("Removed: id1");
  });
});

// ── Tracks ──

describe("formatTrack", () => {
  test("formats track details", () => {
    expect(formatTrack(fixtures.track)).toBe("Track: Thunderstruck - AC/DC");
  });
});

describe("formatSavedTracks", () => {
  test("formats saved tracks list", () => {
    const result = formatSavedTracks(fixtures.savedTracks);
    expect(result).toBe("1. A Buena Vista - Soneros De Verdad, Luis Frank");
  });

  test("handles empty saved tracks", () => {
    expect(formatSavedTracks({ items: [] })).toBe("No saved tracks");
  });
});

describe("formatTrackSave", () => {
  test("formats with items", () => {
    const data = { status: "saved", ids: ["id1"], items: [{ name: "Song", artists: [{ name: "Art" }] }] };
    expect(formatTrackSave(data)).toBe("Saved: Song - Art");
  });
});

describe("formatTrackRemove", () => {
  test("formats removal with IDs", () => {
    const data = { status: "removed", ids: ["abc", "def"] };
    expect(formatTrackRemove(data)).toBe("Removed: abc, def");
  });
});

describe("formatAudioFeatures", () => {
  test("formats audio features", () => {
    const data = { danceability: 0.8, energy: 0.9, tempo: 120, valence: 0.5 };
    const result = formatAudioFeatures(data);
    expect(result).toContain("danceability: 0.8");
    expect(result).toContain("energy: 0.9");
    expect(result).toContain("tempo: 120");
    expect(result).toContain("valence: 0.5");
  });
});

describe("formatRecommendations", () => {
  test("formats recommendation list", () => {
    const data = {
      tracks: [
        { name: "Song A", artists: [{ name: "Art A" }] },
        { name: "Song B", artists: [{ name: "Art B" }] },
      ],
    };
    const result = formatRecommendations(data);
    expect(result).toBe("1. Song A - Art A\n2. Song B - Art B");
  });

  test("handles empty recommendations", () => {
    expect(formatRecommendations({ tracks: [] })).toBe("No recommendations");
  });
});

// ── Playlists ──

describe("formatPlaylist", () => {
  test("formats playlist details", () => {
    const result = formatPlaylist(fixtures.playlistCreated);
    expect(result).toContain("Playlist: Test Playlist by testuser");
    expect(result).toContain("0 items");
  });
});

describe("raw Spotify fallback null-slot safety (I2)", () => {
  test("skips null items in raw formatSearch, formatSavedAlbums, formatSavedTracks, formatTop, and formatFollowing", () => {
    expect(
      formatSearch({ tracks: { items: [null, { name: "Song", artists: [{ name: "Artist" }], type: "track" }] } }),
    ).toContain("1. Song - Artist (track)");
    expect(formatSavedAlbums({ items: [null, { album: { name: "Alb", artists: [{ name: "Art" }] } }] })).toBe(
      "1. Alb - Art",
    );
    expect(formatSavedTracks({ items: [null, { track: { name: "Trk", artists: [{ name: "Art" }] } }] })).toBe(
      "1. Trk - Art",
    );
    expect(formatTop({ items: [null, { name: "Top Artist" }] })).toBe("1. Top Artist");
    expect(formatFollowing({ artists: { items: [null, { name: "Followed Artist" }] } })).toBe("1. Followed Artist");
    expect(formatSavedTracks({ items: [null] })).toBe("No saved tracks");
  });
});

describe("formatPlaylists", () => {
  test("formats playlist list", () => {
    const result = formatPlaylists(fixtures.playlists);
    expect(result).toBe("1. Test Playlist");
  });

  test("handles empty playlists", () => {
    expect(formatPlaylists({ items: [] })).toBe("No playlists");
  });
});

describe("formatPlaylistItems", () => {
  test("formats playlist item list", () => {
    const result = formatPlaylistItems(fixtures.playlistTracks);
    expect(result).toBe("1. Thunderstruck - AC/DC");
  });

  test("handles empty raw playlist items fallback", () => {
    expect(formatPlaylistItems({ items: [] })).toBe("No items in playlist");
  });

  test("renders (unavailable) for raw Spotify unavailable item and track slots (D32, I2)", () => {
    expect(
      formatPlaylistItems({
        items: [
          { added_at: "2026-01-01T00:00:00Z", is_local: false, item: null },
          { added_at: "2026-01-01T00:00:00Z", is_local: false, track: null },
        ],
      }),
    ).toBe("1. (unavailable)\n2. (unavailable)");
  });

  test("renders (unavailable) for raw unavailable slot and null entry without throwing (D32, I2)", () => {
    expect(
      formatPlaylistItems({
        items: [{ added_at: "2026-01-01T00:00:00Z", is_local: false, item: null }, null],
      }),
    ).toBe("1. (unavailable)\n2. (unavailable)");
  });
});

describe("formatPlaylistAdd", () => {
  test("formats with items", () => {
    const data = { ids: ["id1"], items: [{ name: "Song", artists: [{ name: "Art" }] }] };
    expect(formatPlaylistAdd(data)).toBe("Added to playlist: Song - Art");
  });
});

describe("formatPlaylistRemove", () => {
  test("formats removal", () => {
    const data = { ids: ["id1", "id2"] };
    expect(formatPlaylistRemove(data)).toBe("Removed from playlist: id1, id2");
  });
});

describe("formatPlaylistCreate", () => {
  test("formats created playlist", () => {
    expect(formatPlaylistCreate(fixtures.playlistCreated)).toBe("Created playlist: Test Playlist");
  });

  test("formats normalized playlist, playlist items, and playlist replace/clear with full parity (D1, D32, D36)", () => {
    expect(
      formatPlaylistItems({
        items: [
          {
            position: 1,
            added_at: "2026-03-14T18:03:21Z",
            added_by: "alice",
            is_local: false,
            entry: {
              kind: "episode",
              id: "e1",
              uri: "spotify:episode:e1",
              name: "Ep 1",
              show: "Show",
              duration_ms: 1000,
            },
          },
          { position: 2, added_at: null, added_by: null, is_local: false, entry: { kind: "unavailable" } },
        ],
        total: 2,
        limit: 100,
        offset: 0,
      }),
    ).toBe(
      "1. [episode] Ep 1 - Show [added_at=2026-03-14T18:03:21Z]\n2. (unavailable)\nShowing 1-2 of 2 items (offset=0, limit=100)",
    );

    expect(formatPlaylistReplace({ status: "cleared", snapshot_id: "snap_9" })).toBe(
      "Cleared playlist (snapshot=snap_9)",
    );
  });
});

// ── User ──

describe("formatMe", () => {
  test("formats user profile", () => {
    expect(formatMe(fixtures.me)).toBe("testuser (46 followers)");
  });
});

describe("formatTop", () => {
  test("formats top tracks", () => {
    const result = formatTop(fixtures.topTracks);
    expect(result).toBe("1. Texas - BigXthaPlug");
  });

  test("formats top artists (no artists field)", () => {
    const data = { items: [{ name: "AC/DC" }, { name: "Rick Astley" }] };
    const result = formatTop(data);
    expect(result).toBe("1. AC/DC\n2. Rick Astley");
  });

  test("handles empty results", () => {
    expect(formatTop({ items: [] })).toBe("No results");
  });
});

describe("formatFollowing", () => {
  test("formats followed artists", () => {
    const result = formatFollowing(fixtures.followedArtists);
    expect(result).toBe("1. Ruben Gonzalez");
  });

  test("handles no followed artists", () => {
    expect(formatFollowing({ artists: { items: [] } })).toBe("No followed artists");
  });
});

describe("formatFollow", () => {
  test("formats follow with items", () => {
    const data = { status: "followed", ids: ["id1"], items: [{ name: "AC/DC" }] };
    expect(formatFollow(data)).toBe("Followed: AC/DC");
  });
});

describe("formatUnfollow", () => {
  test("formats unfollow with IDs", () => {
    const data = { status: "unfollowed", ids: ["id1"] };
    expect(formatUnfollow(data)).toBe("Unfollowed: id1");
  });
});

// ── Auth ──

describe("formatLogin", () => {
  test("formats logged in with expires_at and scopes parity (D1, D12, I1)", () => {
    expect(formatLogin({ status: "logged_in", expires_at: 123, scope: ["user-read", "user-email"] })).toBe(
      "Logged in\nExpires at: 123\nScopes: user-read, user-email",
    );
  });
});

describe("formatLogout", () => {
  test("returns logged out", () => {
    expect(formatLogout()).toBe("Logged out");
  });
});

describe("formatAuthStatus", () => {
  test("formats valid status with expires_at and scopes", () => {
    expect(formatAuthStatus({ status: "valid", expires_at: 123, scope: ["user-read"] })).toBe(
      "Auth status: valid\nExpires at: 123\nScopes: user-read",
    );
  });

  test("formats expired status with expires_at and scopes", () => {
    expect(formatAuthStatus({ status: "expired", expires_at: 123, scope: ["user-read"] })).toBe(
      "Auth status: expired\nExpires at: 123\nScopes: user-read",
    );
  });

  test("formats corrupted status with TOKEN_CORRUPTED", () => {
    expect(formatAuthStatus({ status: "corrupted", error: "TOKEN_CORRUPTED" })).toBe(
      "Auth status: corrupted (TOKEN_CORRUPTED)",
    );
  });

  test("formats not logged in", () => {
    expect(formatAuthStatus({ status: "not_logged_in" })).toBe("Auth status: not_logged_in");
  });
});

// ── Help / Version ──

describe("formatVersion", () => {
  test("formats version from data", () => {
    expect(formatVersion({ version: "1.2.3" })).toBe("spotify-cli v1.2.3");
  });
});

describe("formatHelp", () => {
  test("formats help with commands", () => {
    const data = {
      usage: "spotify <command> [args]",
      commands: { play: "Start playback", pause: "Pause playback" },
    };
    const result = formatHelp(data);
    expect(result).toContain("Usage: spotify <command> [args]");
    expect(result).toContain("Commands:");
    expect(result).toContain("play");
    expect(result).toContain("Start playback");
    expect(result).toContain("pause");
    expect(result).toContain("Pause playback");
  });
});

describe("formatCommandHelp", () => {
  test("formats command help with subcommands", () => {
    const data = {
      command: "playlist",
      description: "Playlist operations",
      usage: "spotify playlist <subcommand>",
      subcommands: { create: "Create a playlist", list: "List playlists" },
    };
    const result = formatCommandHelp(data);
    expect(result).toContain("playlist");
    expect(result).toContain("Playlist operations");
    expect(result).toContain("Usage: spotify playlist <subcommand>");
    expect(result).toContain("create - Create a playlist");
    expect(result).toContain("list - List playlists");
  });
});

// ── Normalized Catalog & Library Formatters (CL-1..CL-12, D1, D2, D6, D10, D13, D43, I1) ──

describe("normalized Catalog & Library formatters", () => {
  test("formats normalized SearchResults including audiobooks", () => {
    const out = formatSearch({
      query: "dune",
      types: ["track", "audiobook"],
      tracks: {
        items: [
          {
            id: "t1",
            uri: "spotify:track:t1",
            name: "Thunderstruck",
            artists: ["AC/DC"],
            album: "The Razors Edge",
            duration_ms: 292000,
          },
        ],
        total: 1,
        limit: 10,
        offset: 0,
      },
      audiobooks: {
        items: [
          {
            id: "ab1",
            uri: "spotify:audiobook:ab1",
            name: "Dune",
            authors: ["Frank Herbert"],
            total_chapters: 48,
          },
        ],
        total: 1,
        limit: 10,
        offset: 0,
      },
    });
    expect(out).toContain("Tracks (1-1 of 1):");
    expect(out).toContain("1. Thunderstruck - AC/DC (The Razors Edge, 4:52) [id=t1]");
    expect(out).toContain("Audiobooks (1-1 of 1):");
    expect(out).toContain("1. Dune - Frank Herbert (48 chapters) [id=ab1]");
  });

  test("formats normalized Track, Album, Artist, Show, Episode, Audiobook, and Chapters", () => {
    expect(
      formatTrack({
        id: "t1",
        uri: "spotify:track:t1",
        name: "Thunderstruck",
        artists: ["AC/DC"],
        album: "The Razors Edge",
        duration_ms: 292000,
        explicit: false,
        track_number: 1,
        disc_number: 1,
      }),
    ).toContain("Duration: 4:52 | Explicit: no | Track: 1 | Disc: 1");

    expect(
      formatAlbum({
        id: "al1",
        uri: "spotify:album:al1",
        name: "The Razors Edge",
        artists: ["AC/DC"],
        album_type: "album",
        release_date: "1990-09-24",
        total_tracks: 12,
        label: "ATCO",
      }),
    ).toContain("Label: ATCO");

    expect(
      formatArtist({
        id: "ar1",
        uri: "spotify:artist:ar1",
        name: "AC/DC",
        genres: ["hard rock"],
        followers: 31000000,
        popularity: 84,
      }),
    ).toContain("Followers: 31000000 | Popularity: 84");

    expect(
      formatArtistAlbums({
        items: [
          {
            id: "al1",
            uri: "spotify:album:al1",
            name: "The Razors Edge",
            artists: ["AC/DC"],
            album_type: "album",
            release_date: "1990-09-24",
            total_tracks: 12,
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ).toContain("Artist albums (1-1 of 1):");

    expect(
      formatShow({
        id: "sh1",
        uri: "spotify:show:sh1",
        name: "Science Show",
        publisher: "Science Radio",
        description: "Weekly science stories",
        total_episodes: 42,
        explicit: false,
      }),
    ).toContain("Episodes: 42 | Explicit: no");

    expect(
      formatShowEpisodes({
        items: [
          {
            id: "ep1",
            uri: "spotify:episode:ep1",
            name: "How Sound Works",
            description: "Waves",
            duration_ms: 1800000,
            release_date: "2026-01-10",
            explicit: false,
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ).toContain("Show episodes (1-1 of 1):");

    expect(
      formatEpisode({
        id: "ep1",
        uri: "spotify:episode:ep1",
        name: "How Sound Works",
        show: "Science Show",
        description: "Waves",
        duration_ms: 1800000,
        release_date: "2026-01-10",
        explicit: false,
      }),
    ).toContain("How Sound Works - Science Show");

    expect(
      formatAudiobook({
        id: "ab1",
        uri: "spotify:audiobook:ab1",
        name: "Dune",
        authors: ["Frank Herbert"],
        narrators: ["Scott Brick"],
        publisher: "Macmillan Audio",
        description: "Desert planet saga",
        total_chapters: 48,
        explicit: false,
      }),
    ).toContain("Narrators: Scott Brick | Publisher: Macmillan Audio");

    expect(
      formatAudiobookChapters({
        items: [
          {
            id: "ch1",
            uri: "spotify:chapter:ch1",
            name: "Chapter 1",
            chapter_number: 1,
            description: "Opening",
            duration_ms: 900000,
            release_date: "2007-01-01",
            explicit: false,
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ).toContain("Audiobook chapters (1-1 of 1):");
  });

  test("formats normalized saved lists, library mutations, user profile, top items, audio features, and recommendations", () => {
    expect(formatSavedShows({ items: [], total: 0, limit: 20, offset: 0 })).toBe("No saved shows");
    expect(formatSavedEpisodes({ items: [], total: 0, limit: 20, offset: 0 })).toBe("No saved episodes");
    expect(formatSavedAudiobooks({ items: [], total: 0, limit: 20, offset: 0 })).toBe("No saved audiobooks");

    expect(
      formatLibraryMutation({
        status: "saved",
        uris: ["spotify:audiobook:ab1"],
        ids: ["ab1"],
        items: [{ type: "audiobook", id: "ab1", name: "Dune", authors: "Frank Herbert" }],
      }),
    ).toBe("Saved to library (1 items):\n1. Dune - Frank Herbert");

    expect(
      formatTrackSave({
        status: "saved",
        uris: ["spotify:track:t1"],
        ids: ["t1"],
        items: [{ type: "track", id: "t1", name: "Thunderstruck", artist: "AC/DC", album: "The Razors Edge" }],
      }),
    ).toBe("Saved to library (1 items):\n1. Thunderstruck - AC/DC (The Razors Edge)");

    expect(
      formatFollow({
        status: "followed",
        uris: ["spotify:artist:ar1"],
        ids: ["ar1"],
        items: [{ type: "artist", id: "ar1", name: "AC/DC" }],
      }),
    ).toBe("Followed (1 artists):\n1. AC/DC");

    expect(
      formatMe({
        id: "u1",
        uri: "spotify:user:u1",
        display_name: "Alice",
        country: "US",
        product: "premium",
        followers: 42,
      }),
    ).toBe("Alice (id=u1)\nProduct: premium | Country: US | Followers: 42\nURI: spotify:user:u1");

    expect(
      formatTop({
        type: "artists",
        items: [{ id: "ar1", uri: "spotify:artist:ar1", name: "AC/DC", genres: ["rock"], followers: 100 }],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ).toContain("Top artists (1-1 of 1):");

    expect(
      formatFollowing({
        items: [{ id: "ar1", uri: "spotify:artist:ar1", name: "AC/DC", genres: ["rock"], followers: 100 }],
        total: 2,
        limit: 1,
        after: "ar1",
      }),
    ).toContain("Followed artists (1 of 2, next_after=ar1):");

    expect(
      formatAudioFeatures({
        id: "t1",
        uri: "spotify:track:t1",
        danceability: 0.74,
        energy: 0.88,
        valence: 0.62,
        tempo: 133.5,
        loudness: -5.2,
        key: 4,
        mode: 1,
        acousticness: 0.02,
        instrumentalness: 0.01,
        liveness: 0.14,
        speechiness: 0.04,
        duration_ms: 292000,
        time_signature: 4,
      }),
    ).toContain("Tempo: 133.5 BPM");

    expect(
      formatRecommendations({
        tracks: [
          {
            id: "t1",
            uri: "spotify:track:t1",
            name: "Thunderstruck",
            artists: ["AC/DC"],
            album: "The Razors Edge",
            duration_ms: 292000,
            explicit: false,
          },
        ],
      }),
    ).toContain("Recommendations (1 tracks):");
  });

  test("handles null slots and non-array items safely in raw fallback formatters (I2)", () => {
    expect(formatArtistAlbums({ items: [null, { name: "The Razors Edge" }, undefined] })).toBe("1. The Razors Edge");
    expect(formatArtistAlbums({ items: [null, undefined] })).toBe("No albums for artist");
    expect(formatArtistAlbums({ items: "not-an-array" })).toBe("No albums for artist");

    expect(formatShowEpisodes({ items: [null, { name: "How Sound Works" }] })).toBe("1. How Sound Works");
    expect(formatShowEpisodes({ items: [null] })).toBe("No episodes in show");
    expect(formatShowEpisodes({ items: { broken: true } })).toBe("No episodes in show");

    expect(formatAudiobookChapters({ items: [null, { name: "Chapter 1" }] })).toBe("1. Chapter 1");
    expect(formatAudiobookChapters({ items: [null] })).toBe("No chapters in audiobook");
    expect(formatAudiobookChapters({ items: 42 })).toBe("No chapters in audiobook");
  });
});
