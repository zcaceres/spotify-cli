import type { ResolvedMatch } from "../shared/entity.ts";
import type {
  CatalogAlbum,
  CatalogAlbumTrack,
  CatalogArtist,
  CatalogArtistAlbum,
  CatalogPage,
  CatalogTrack,
  SearchResults,
} from "./nouns.ts";

/** Output rendering mode for catalog formatters (D1, I1). */
export type CatalogOutputMode = "json" | "text";

function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function appendSearchedLines(lines: string[], searched: readonly ResolvedMatch[] | undefined): void {
  if (searched === undefined || searched.length === 0) return;
  for (const item of searched) {
    lines.push(`Searched: "${item.query}" -> ${item.match.name} (${item.match.id})`);
  }
}

/**
 * Format {@link SearchResults} in JSON or `--text` mode with full field parity (CL-1, D1, D45, I1).
 *
 * @param results - Normalized multi-bucket search results.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSearchResultsLines(results: SearchResults, mode: CatalogOutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(results)];
  }

  const lines: string[] = [];

  if (results.tracks !== undefined && results.tracks.items.length > 0) {
    lines.push(`Tracks (${results.tracks.items.length} of ${results.tracks.total}):`);
    results.tracks.items.forEach((track, index) => {
      const artists = track.artists.join(", ");
      const duration = formatDurationMs(track.duration_ms);
      lines.push(`${index + 1}. ${track.name} - ${artists} (${track.album}, ${duration}) [id=${track.id}]`);
    });
  }

  if (results.albums !== undefined && results.albums.items.length > 0) {
    lines.push(`Albums (${results.albums.items.length} of ${results.albums.total}):`);
    results.albums.items.forEach((album, index) => {
      const artists = album.artists.join(", ");
      lines.push(
        `${index + 1}. ${album.name} - ${artists} (${album.release_date}, ${album.total_tracks} tracks) [id=${album.id}]`,
      );
    });
  }

  if (results.artists !== undefined && results.artists.items.length > 0) {
    lines.push(`Artists (${results.artists.items.length} of ${results.artists.total}):`);
    results.artists.items.forEach((artist, index) => {
      const genres = artist.genres.length > 0 ? artist.genres.join(", ") : "none";
      lines.push(`${index + 1}. ${artist.name} (genres=${genres}, followers=${artist.followers}) [id=${artist.id}]`);
    });
  }

  if (results.playlists !== undefined && results.playlists.items.length > 0) {
    lines.push(`Playlists (${results.playlists.items.length} of ${results.playlists.total}):`);
    results.playlists.items.forEach((playlist, index) => {
      lines.push(`${index + 1}. ${playlist.name} by ${playlist.owner} (${playlist.total} items) [id=${playlist.id}]`);
    });
  }

  if (results.shows !== undefined && results.shows.items.length > 0) {
    lines.push(`Shows (${results.shows.items.length} of ${results.shows.total}):`);
    results.shows.items.forEach((show, index) => {
      lines.push(`${index + 1}. ${show.name} - ${show.publisher} (${show.total_episodes} episodes) [id=${show.id}]`);
    });
  }

  if (results.episodes !== undefined && results.episodes.items.length > 0) {
    lines.push(`Episodes (${results.episodes.items.length} of ${results.episodes.total}):`);
    results.episodes.items.forEach((episode, index) => {
      const duration = formatDurationMs(episode.duration_ms);
      lines.push(`${index + 1}. ${episode.name} - ${episode.show} (${duration}) [id=${episode.id}]`);
    });
  }

  if (results.audiobooks !== undefined && results.audiobooks.items.length > 0) {
    lines.push(`Audiobooks (${results.audiobooks.items.length} of ${results.audiobooks.total}):`);
    results.audiobooks.items.forEach((audiobook, index) => {
      const authors = audiobook.authors.join(", ");
      lines.push(
        `${index + 1}. ${audiobook.name} - ${authors} (${audiobook.total_chapters} chapters) [id=${audiobook.id}]`,
      );
    });
  }

  if (lines.length === 0) {
    return ["No results found"];
  }

  return lines;
}

/**
 * Format a {@link CatalogTrack} in JSON or `--text` mode with full field parity (CL-2, D1, I1).
 *
 * @param track - Normalized track details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatTrackLines(track: CatalogTrack, mode: CatalogOutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(track)];
  }
  const metaParts = [`Duration: ${formatDurationMs(track.duration_ms)}`, `Explicit: ${track.explicit ? "yes" : "no"}`];
  if (track.track_number !== undefined) metaParts.push(`Track: ${track.track_number}`);
  if (track.disc_number !== undefined) metaParts.push(`Disc: ${track.disc_number}`);
  const lines = [
    `${track.name} - ${track.artists.join(", ")}`,
    `Album: ${track.album}`,
    metaParts.join(" | "),
    `URI: ${track.uri}`,
  ];
  appendSearchedLines(lines, track.searched);
  return lines;
}

/**
 * Format a {@link CatalogAlbum} in JSON or `--text` mode with full field parity (CL-3, D1, I1).
 *
 * @param album - Normalized album details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAlbumLines(album: CatalogAlbum, mode: CatalogOutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(album)];
  }
  const lines = [
    `${album.name} - ${album.artists.join(", ")}`,
    `Type: ${album.album_type} | Released: ${album.release_date} | Tracks: ${album.total_tracks}`,
    `URI: ${album.uri}`,
  ];
  if (album.label !== undefined && album.label.length > 0) {
    lines.splice(2, 0, `Label: ${album.label}`);
  }
  appendSearchedLines(lines, album.searched);
  return lines;
}

/**
 * Format a paginated list of {@link CatalogAlbumTrack} items in JSON or `--text` mode (CL-3, D1, I1).
 *
 * @param page - Normalized album tracks page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAlbumTracksLines(
  page: CatalogPage<CatalogAlbumTrack>,
  mode: CatalogOutputMode,
): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(page)];
  }
  if (page.total === 0) {
    const emptyLines = ["No tracks in album"];
    appendSearchedLines(emptyLines, page.searched);
    return emptyLines;
  }
  if (page.items.length === 0) {
    const emptyPageLines = [`No tracks on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
    appendSearchedLines(emptyPageLines, page.searched);
    return emptyPageLines;
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Album tracks (${start}-${end} of ${page.total}):`];
  page.items.forEach((track, index) => {
    const artists = track.artists.join(", ");
    const duration = formatDurationMs(track.duration_ms);
    lines.push(`${page.offset + index + 1}. ${track.name} - ${artists} (${duration}) [id=${track.id}]`);
  });
  appendSearchedLines(lines, page.searched);
  return lines;
}

/**
 * Format a {@link CatalogArtist} in JSON or `--text` mode with full field parity (CL-4, D1, I1).
 *
 * @param artist - Normalized artist details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatArtistLines(artist: CatalogArtist, mode: CatalogOutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(artist)];
  }
  const genres = artist.genres.length > 0 ? artist.genres.join(", ") : "none";
  const metaParts = [`Genres: ${genres}`, `Followers: ${artist.followers}`];
  if (artist.popularity !== undefined) metaParts.push(`Popularity: ${artist.popularity}`);
  const lines = [artist.name, metaParts.join(" | "), `URI: ${artist.uri}`];
  appendSearchedLines(lines, artist.searched);
  return lines;
}

/**
 * Format a paginated list of {@link CatalogArtistAlbum} items in JSON or `--text` mode (CL-4, D1, I1).
 *
 * @param page - Normalized artist albums page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatArtistAlbumsLines(
  page: CatalogPage<CatalogArtistAlbum>,
  mode: CatalogOutputMode,
): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(page)];
  }
  if (page.total === 0) {
    const emptyLines = ["No albums for artist"];
    appendSearchedLines(emptyLines, page.searched);
    return emptyLines;
  }
  if (page.items.length === 0) {
    const emptyPageLines = [`No albums on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
    appendSearchedLines(emptyPageLines, page.searched);
    return emptyPageLines;
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Artist albums (${start}-${end} of ${page.total}):`];
  page.items.forEach((album, index) => {
    lines.push(
      `${page.offset + index + 1}. ${album.name} (${album.album_type}, ${album.release_date}, ${album.total_tracks} tracks) [id=${album.id}]`,
    );
  });
  appendSearchedLines(lines, page.searched);
  return lines;
}
