import {
  parseAlbum,
  parseAlbumTracks,
  parseFollowedArtists,
  parseSavedAlbums,
  parseSavedTracks,
  parseSearchResults,
  parseTopItems,
  parseTrack,
  parseUserProfile,
} from "../src/catalog/verbs.ts";
import { parseCurrentlyPlaying, parseDevices, parsePlayHistory, parseQueue } from "../src/playback/verbs.ts";
import { parsePlaylist, parsePlaylistItems, parsePlaylistList } from "../src/playlists/verbs.ts";
import type { Result } from "../src/shared/types.ts";

const results: { fixture: string; status: string; errors?: unknown }[] = [];

async function validate(
  name: string,
  parser: (data: unknown) => Result<unknown, { readonly message: string }>,
  file: string,
) {
  try {
    const data: unknown = await Bun.file(`fixtures/${file}`).json();
    const result = parser(data);
    if (result.ok) {
      results.push({ fixture: name, status: "PASS" });
    } else {
      results.push({ fixture: name, status: "FAIL", errors: result.error });
    }
  } catch (e) {
    results.push({ fixture: name, status: "ERROR", errors: String(e) });
  }
}

// Auth & User
await validate("me", parseUserProfile, "me.json");

// Player
await validate("now", parseCurrentlyPlaying, "now.json");
await validate("devices", parseDevices, "devices.json");
await validate("queue", parseQueue, "queue.json");
await validate("recent", parsePlayHistory, "recent.json");

// Search
await validate("search-tracks", (d) => parseSearchResults(d, "fixture", ["track"]), "search-tracks.json");
await validate("search-artists", (d) => parseSearchResults(d, "fixture", ["artist"]), "search-artists.json");
await validate("search-albums", (d) => parseSearchResults(d, "fixture", ["album"]), "search-albums.json");
await validate("search-playlists", (d) => parseSearchResults(d, "fixture", ["playlist"]), "search-playlists.json");

// Tracks
await validate("track", parseTrack, "track.json");
await validate("saved-tracks", parseSavedTracks, "saved-tracks.json");

// Albums
await validate("album", parseAlbum, "album.json");
await validate("album-tracks", parseAlbumTracks, "album-tracks.json");
await validate("saved-albums", parseSavedAlbums, "saved-albums.json");

// Playlists
await validate("playlists", parsePlaylistList, "playlists.json");
await validate("playlist", parsePlaylist, "playlist.json");
await validate("playlist-tracks", parsePlaylistItems, "playlist-tracks.json");

// User
await validate("top-artists", (d) => parseTopItems(d, "artists"), "top-artists.json");
await validate("top-tracks", (d) => parseTopItems(d, "tracks"), "top-tracks.json");
await validate("following", parseFollowedArtists, "following.json");

// Report
console.log("\n=== FIXTURE VALIDATION REPORT ===\n");
const passed = results.filter((r) => r.status === "PASS");
const failed = results.filter((r) => r.status === "FAIL");
const errored = results.filter((r) => r.status === "ERROR");

for (const r of results) {
  const icon = r.status === "PASS" ? "OK" : r.status === "FAIL" ? "FAIL" : "ERR";
  console.log(`  [${icon}] ${r.fixture}`);
}

console.log(`\n${passed.length} passed, ${failed.length} failed, ${errored.length} errors\n`);

if (failed.length > 0 || errored.length > 0) {
  console.log("=== FAILURES ===\n");
  for (const r of [...failed, ...errored]) {
    console.log(`--- ${r.fixture} ---`);
    console.log(JSON.stringify(r.errors, null, 2));
    console.log();
  }
  process.exit(1);
}
