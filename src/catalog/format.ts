import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";
import type { OutputMode } from "../shared/types.ts";
import type {
  Album,
  AlbumTrack,
  Artist,
  ArtistAlbum,
  Audiobook,
  AudioFeatures,
  CatalogPage,
  Chapter,
  Episode,
  FollowedArtistsPage,
  LibraryMutationResult,
  Recommendations,
  SavedItem,
  SearchResults,
  Show,
  TopItemsPage,
  Track,
  UserProfile,
} from "./nouns.ts";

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

function appendSearchBucket<T>(
  lines: string[],
  heading: string,
  emptyLabel: string,
  bucket: CatalogPage<T> | undefined,
  formatItem: (item: T) => string,
): void {
  if (bucket === undefined) return;
  if (bucket.items.length === 0) {
    if (bucket.total > 0) {
      lines.push(
        `No ${emptyLabel} on this page (total=${bucket.total}, offset=${bucket.offset}, limit=${bucket.limit})`,
      );
    }
    return;
  }
  const start = bucket.offset + 1;
  const end = bucket.offset + bucket.items.length;
  lines.push(`${heading} (${start}-${end} of ${bucket.total}):`);
  bucket.items.forEach((item, index) => {
    lines.push(`${bucket.offset + index + 1}. ${formatItem(item)}`);
  });
}

/**
 * Format {@link SearchResults} in JSON or `--text` mode with full field parity (CL-1, D1, D45, I1).
 *
 * @param results - Normalized multi-bucket search results.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSearchResultsLines(results: SearchResults, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(results)];
  }

  const lines: string[] = [];

  appendSearchBucket(lines, "Tracks", "tracks", results.tracks, (track) => {
    const artists = track.artists.join(", ");
    const duration = formatDurationMs(track.duration_ms);
    return `${track.name} - ${artists} (${track.album}, ${duration}) [id=${track.id}]`;
  });

  appendSearchBucket(lines, "Albums", "albums", results.albums, (album) => {
    const artists = album.artists.join(", ");
    return `${album.name} - ${artists} (${album.release_date}, ${album.total_tracks} tracks) [id=${album.id}]`;
  });

  appendSearchBucket(lines, "Artists", "artists", results.artists, (artist) => {
    const genres = artist.genres.length > 0 ? artist.genres.join(", ") : "none";
    return `${artist.name} (genres=${genres}, followers=${artist.followers}) [id=${artist.id}]`;
  });

  appendSearchBucket(
    lines,
    "Playlists",
    "playlists",
    results.playlists,
    (playlist) => `${playlist.name} by ${playlist.owner} (${playlist.total} items) [id=${playlist.id}]`,
  );

  appendSearchBucket(
    lines,
    "Shows",
    "shows",
    results.shows,
    (show) => `${show.name} - ${show.publisher} (${show.total_episodes} episodes) [id=${show.id}]`,
  );

  appendSearchBucket(lines, "Episodes", "episodes", results.episodes, (episode) => {
    const duration = formatDurationMs(episode.duration_ms);
    const meta = episode.release_date.length > 0 ? `${episode.release_date}, ${duration}` : duration;
    return `${episode.name} - ${episode.show} (${meta}) [id=${episode.id}]`;
  });

  appendSearchBucket(lines, "Audiobooks", "audiobooks", results.audiobooks, (audiobook) => {
    const authors = audiobook.authors.join(", ");
    return `${audiobook.name} - ${authors} (${audiobook.total_chapters} chapters) [id=${audiobook.id}]`;
  });

  if (lines.length === 0) {
    return ["No results found"];
  }

  return lines;
}

/**
 * Format a {@link Track} in JSON or `--text` mode with full field parity (CL-2, D1, I1).
 *
 * @param track - Normalized track details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatTrackLines(track: Track, mode: OutputMode): readonly string[] {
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
 * Format a {@link Album} in JSON or `--text` mode with full field parity (CL-3, D1, I1).
 *
 * @param album - Normalized album details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAlbumLines(album: Album, mode: OutputMode): readonly string[] {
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
 * Format a paginated list of {@link AlbumTrack} items in JSON or `--text` mode (CL-3, D1, I1).
 *
 * @param page - Normalized album tracks page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAlbumTracksLines(page: CatalogPage<AlbumTrack>, mode: OutputMode): readonly string[] {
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
 * Format a {@link Artist} in JSON or `--text` mode with full field parity (CL-4, D1, I1).
 *
 * @param artist - Normalized artist details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatArtistLines(artist: Artist, mode: OutputMode): readonly string[] {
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
 * Format a paginated list of {@link ArtistAlbum} items in JSON or `--text` mode (CL-4, D1, I1).
 *
 * @param page - Normalized artist albums page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatArtistAlbumsLines(page: CatalogPage<ArtistAlbum>, mode: OutputMode): readonly string[] {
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
    const heading = album.artists.length > 0 ? `${album.name} - ${album.artists.join(", ")}` : album.name;
    lines.push(
      `${page.offset + index + 1}. ${heading} (${album.album_type}, ${album.release_date}, ${album.total_tracks} tracks) [id=${album.id}]`,
    );
  });
  appendSearchedLines(lines, page.searched);
  return lines;
}

/**
 * Format a {@link Show} in JSON or `--text` mode with full field parity (CL-5, D1, I1).
 *
 * @param show - Normalized show details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatShowLines(show: Show, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(show)];
  }
  const lines = [
    `${show.name} - ${show.publisher}`,
    `Episodes: ${show.total_episodes} | Explicit: ${show.explicit ? "yes" : "no"}`,
  ];
  if (show.description.length > 0) {
    lines.push(`Description: ${show.description}`);
  }
  lines.push(`URI: ${show.uri}`);
  appendSearchedLines(lines, show.searched);
  return lines;
}

/**
 * Format a paginated list of {@link Episode} items for `show episodes` (CL-5, D1, I1).
 *
 * @param page - Normalized show episodes page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatShowEpisodesLines(page: CatalogPage<Episode>, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(page)];
  }
  if (page.total === 0) {
    const emptyLines = ["No episodes in show"];
    appendSearchedLines(emptyLines, page.searched);
    return emptyLines;
  }
  if (page.items.length === 0) {
    const emptyPageLines = [
      `No episodes on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`,
    ];
    appendSearchedLines(emptyPageLines, page.searched);
    return emptyPageLines;
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Show episodes (${start}-${end} of ${page.total}):`];
  page.items.forEach((episode, index) => {
    const duration = formatDurationMs(episode.duration_ms);
    const meta = episode.release_date.length > 0 ? `${episode.release_date}, ${duration}` : duration;
    lines.push(`${page.offset + index + 1}. ${episode.name} (${meta}) [id=${episode.id}]`);
  });
  appendSearchedLines(lines, page.searched);
  return lines;
}

/**
 * Format a {@link Episode} in JSON or `--text` mode with full field parity (CL-6, D1, I1).
 *
 * @param episode - Normalized episode details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatEpisodeLines(episode: Episode, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(episode)];
  }
  const heading = episode.show !== undefined ? `${episode.name} - ${episode.show}` : episode.name;
  const metaParts: string[] = [];
  if (episode.release_date.length > 0) metaParts.push(`Released: ${episode.release_date}`);
  metaParts.push(`Duration: ${formatDurationMs(episode.duration_ms)}`);
  metaParts.push(`Explicit: ${episode.explicit ? "yes" : "no"}`);
  const lines = [heading, metaParts.join(" | ")];
  if (episode.description.length > 0) {
    lines.push(`Description: ${episode.description}`);
  }
  lines.push(`URI: ${episode.uri}`);
  appendSearchedLines(lines, episode.searched);
  return lines;
}

/**
 * Format a {@link Audiobook} in JSON or `--text` mode with full field parity (CL-7, D1, I1).
 *
 * @param audiobook - Normalized audiobook details.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAudiobookLines(audiobook: Audiobook, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(audiobook)];
  }
  const authors = audiobook.authors.length > 0 ? audiobook.authors.join(", ") : "unknown";
  const narrators = audiobook.narrators.length > 0 ? audiobook.narrators.join(", ") : "none";
  const lines = [
    `${audiobook.name} - ${authors}`,
    `Narrators: ${narrators} | Publisher: ${audiobook.publisher}`,
    `Chapters: ${audiobook.total_chapters} | Explicit: ${audiobook.explicit ? "yes" : "no"}`,
  ];
  if (audiobook.description.length > 0) {
    lines.push(`Description: ${audiobook.description}`);
  }
  lines.push(`URI: ${audiobook.uri}`);
  appendSearchedLines(lines, audiobook.searched);
  return lines;
}

/**
 * Format a paginated list of {@link Chapter} items for `audiobook chapters` (CL-7, D1, D45, I1).
 *
 * @param page - Normalized audiobook chapters page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAudiobookChaptersLines(page: CatalogPage<Chapter>, mode: OutputMode): readonly string[] {
  if (mode === "json") {
    return [JSON.stringify(page)];
  }
  if (page.total === 0) {
    const emptyLines = ["No chapters in audiobook"];
    appendSearchedLines(emptyLines, page.searched);
    return emptyLines;
  }
  if (page.items.length === 0) {
    const emptyPageLines = [
      `No chapters on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`,
    ];
    appendSearchedLines(emptyPageLines, page.searched);
    return emptyPageLines;
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Audiobook chapters (${start}-${end} of ${page.total}):`];
  page.items.forEach((chapter, index) => {
    const duration = formatDurationMs(chapter.duration_ms);
    lines.push(`${page.offset + index + 1}. ${chapter.name} (${duration}) [id=${chapter.id}]`);
  });
  appendSearchedLines(lines, page.searched);
  return lines;
}

function addedSuffix(addedAt: string | undefined): string {
  return addedAt !== undefined && addedAt.length > 0 ? ` [added=${addedAt}]` : "";
}

function formatSummaryLine(summary: ItemSummary): string {
  switch (summary.type) {
    case "track":
      return `${summary.name} - ${summary.artist} (${summary.album})`;
    case "episode":
      return `[episode] ${summary.name} - ${summary.show}`;
    case "album":
      return `${summary.name} - ${summary.artist}`;
    case "artist":
      return summary.name;
    case "playlist":
      return `${summary.name} - ${summary.owner}`;
    case "show":
      return `${summary.name} - ${summary.publisher}`;
    case "audiobook":
      return `${summary.name} - ${summary.authors}`;
    default:
      return summary satisfies never;
  }
}

/**
 * Format saved tracks page in JSON or `--text` mode (CL-8, D1, I1).
 *
 * @param page - Normalized saved tracks page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSavedTracksLines(page: CatalogPage<SavedItem<Track>>, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.total === 0) return ["No saved tracks"];
  if (page.items.length === 0) {
    return [`No saved tracks on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Saved tracks (${start}-${end} of ${page.total}):`];
  page.items.forEach((saved, index) => {
    const track = saved.item;
    const artists = track.artists.join(", ");
    const duration = formatDurationMs(track.duration_ms);
    lines.push(
      `${page.offset + index + 1}. ${track.name} - ${artists} (${track.album}, ${duration})${addedSuffix(saved.added_at)} [id=${track.id}]`,
    );
  });
  return lines;
}

/**
 * Format saved albums page in JSON or `--text` mode (CL-8, D1, I1).
 *
 * @param page - Normalized saved albums page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSavedAlbumsLines(page: CatalogPage<SavedItem<Album>>, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.total === 0) return ["No saved albums"];
  if (page.items.length === 0) {
    return [`No saved albums on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Saved albums (${start}-${end} of ${page.total}):`];
  page.items.forEach((saved, index) => {
    const album = saved.item;
    const artists = album.artists.join(", ");
    lines.push(
      `${page.offset + index + 1}. ${album.name} - ${artists} (${album.release_date}, ${album.total_tracks} tracks)${addedSuffix(saved.added_at)} [id=${album.id}]`,
    );
  });
  return lines;
}

/**
 * Format saved shows page in JSON or `--text` mode (CL-8, D1, D40, I1).
 *
 * @param page - Normalized saved shows page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSavedShowsLines(page: CatalogPage<SavedItem<Show>>, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.total === 0) return ["No saved shows"];
  if (page.items.length === 0) {
    return [`No saved shows on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Saved shows (${start}-${end} of ${page.total}):`];
  page.items.forEach((saved, index) => {
    const show = saved.item;
    lines.push(
      `${page.offset + index + 1}. ${show.name} - ${show.publisher} (${show.total_episodes} episodes)${addedSuffix(saved.added_at)} [id=${show.id}]`,
    );
  });
  return lines;
}

/**
 * Format saved episodes page in JSON or `--text` mode (CL-8, D1, D40, I1).
 *
 * @param page - Normalized saved episodes page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSavedEpisodesLines(page: CatalogPage<SavedItem<Episode>>, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.total === 0) return ["No saved episodes"];
  if (page.items.length === 0) {
    return [`No saved episodes on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Saved episodes (${start}-${end} of ${page.total}):`];
  page.items.forEach((saved, index) => {
    const episode = saved.item;
    const heading = episode.show !== undefined ? `${episode.name} - ${episode.show}` : episode.name;
    const duration = formatDurationMs(episode.duration_ms);
    const meta = episode.release_date.length > 0 ? `${episode.release_date}, ${duration}` : duration;
    lines.push(`${page.offset + index + 1}. ${heading} (${meta})${addedSuffix(saved.added_at)} [id=${episode.id}]`);
  });
  return lines;
}

/**
 * Format saved audiobooks page in JSON or `--text` mode (CL-8, D1, D40, I1).
 *
 * @param page - Normalized saved audiobooks page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatSavedAudiobooksLines(
  page: CatalogPage<SavedItem<Audiobook>>,
  mode: OutputMode,
): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.total === 0) return ["No saved audiobooks"];
  if (page.items.length === 0) {
    return [`No saved audiobooks on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
  }
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const lines = [`Saved audiobooks (${start}-${end} of ${page.total}):`];
  page.items.forEach((saved, index) => {
    const audiobook = saved.item;
    const authors = audiobook.authors.length > 0 ? audiobook.authors.join(", ") : "unknown";
    lines.push(
      `${page.offset + index + 1}. ${audiobook.name} - ${authors} (${audiobook.total_chapters} chapters)${addedSuffix(saved.added_at)} [id=${audiobook.id}]`,
    );
  });
  return lines;
}

/**
 * Format cursor-paginated followed artists in JSON or `--text` mode (CL-8, D1, D41, I1).
 *
 * @param page - Normalized followed artists cursor page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatFollowedArtistsLines(page: FollowedArtistsPage, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.total === 0) return ["No followed artists"];
  const cursorPart = page.after !== undefined ? `, next_after=${page.after}` : "";
  if (page.items.length === 0) {
    return [`No followed artists on this page (total=${page.total}, limit=${page.limit}${cursorPart})`];
  }
  const lines = [`Followed artists (${page.items.length} of ${page.total}${cursorPart}):`];
  page.items.forEach((artist, index) => {
    const genres = artist.genres.length > 0 ? artist.genres.join(", ") : "none";
    lines.push(`${index + 1}. ${artist.name} (genres=${genres}, followers=${artist.followers}) [id=${artist.id}]`);
  });
  return lines;
}

/**
 * Format a {@link LibraryMutationResult} (`save`, `remove`, `follow`, `unfollow`) in JSON or `--text` mode (CL-9, D1, D43, I1).
 *
 * @param result - Normalized library/follow mutation result.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatLibraryMutationLines(result: LibraryMutationResult, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(result)];
  const count = result.uris.length;
  let heading: string;
  switch (result.status) {
    case "saved":
      heading = `Saved to library (${count} items):`;
      break;
    case "removed":
      heading = `Removed from library (${count} items):`;
      break;
    case "followed":
      heading = `Followed (${count} artists):`;
      break;
    case "unfollowed":
      heading = `Unfollowed (${count} artists):`;
      break;
    default:
      return result.status satisfies never;
  }

  const lines = [heading];
  if (result.items !== undefined && result.items.length > 0) {
    result.items.forEach((summary, index) => {
      lines.push(`${index + 1}. ${formatSummaryLine(summary)}`);
    });
  } else if (result.uris.length <= 10) {
    result.uris.forEach((uri, index) => {
      lines.push(`${index + 1}. ${uri}`);
    });
  } else {
    lines.push(`${result.uris.length} URIs`);
  }
  appendSearchedLines(lines, result.searched);
  return lines;
}

/**
 * Format {@link UserProfile} in JSON or `--text` mode with full field parity (CL-10, D1, D41, I1).
 *
 * @param profile - Normalized user profile.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatUserProfileLines(profile: UserProfile, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(profile)];
  const metaParts: string[] = [];
  if (profile.product !== undefined) metaParts.push(`Product: ${profile.product}`);
  if (profile.country !== undefined) metaParts.push(`Country: ${profile.country}`);
  metaParts.push(`Followers: ${profile.followers}`);
  const lines = [`${profile.display_name} (id=${profile.id})`, metaParts.join(" | ")];
  if (profile.email !== undefined) {
    lines.push(`Email: ${profile.email}`);
  }
  lines.push(`URI: ${profile.uri}`);
  return lines;
}

/**
 * Format {@link TopItemsPage} (`tracks` or `artists`) in JSON or `--text` mode (CL-10, D1, D41, I1).
 *
 * @param page - Normalized top items page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatTopItemsLines(page: TopItemsPage, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  switch (page.type) {
    case "tracks": {
      if (page.total === 0) return ["No top tracks"];
      if (page.items.length === 0) {
        return [`No top tracks on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
      }
      const start = page.offset + 1;
      const end = page.offset + page.items.length;
      const lines = [`Top tracks (${start}-${end} of ${page.total}):`];
      page.items.forEach((track, index) => {
        const artists = track.artists.join(", ");
        const duration = formatDurationMs(track.duration_ms);
        lines.push(
          `${page.offset + index + 1}. ${track.name} - ${artists} (${track.album}, ${duration}) [id=${track.id}]`,
        );
      });
      return lines;
    }
    case "artists": {
      if (page.total === 0) return ["No top artists"];
      if (page.items.length === 0) {
        return [`No top artists on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`];
      }
      const start = page.offset + 1;
      const end = page.offset + page.items.length;
      const lines = [`Top artists (${start}-${end} of ${page.total}):`];
      page.items.forEach((artist, index) => {
        const genres = artist.genres.length > 0 ? artist.genres.join(", ") : "none";
        lines.push(
          `${page.offset + index + 1}. ${artist.name} (genres=${genres}, followers=${artist.followers}) [id=${artist.id}]`,
        );
      });
      return lines;
    }
    default:
      return page satisfies never;
  }
}

/**
 * Format {@link AudioFeatures} in JSON or `--text` mode with full field parity (CL-11, D1, D3, D45, I1).
 *
 * @param features - Normalized audio features.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatAudioFeaturesLines(features: AudioFeatures, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(features)];
  const lines = [
    `Audio features (id=${features.id}):`,
    `Tempo: ${features.tempo.toFixed(1)} BPM | Key: ${features.key} | Mode: ${features.mode} | Time signature: ${features.time_signature} | Duration: ${formatDurationMs(features.duration_ms)}`,
    `Danceability: ${features.danceability.toFixed(2)} | Energy: ${features.energy.toFixed(2)} | Valence: ${features.valence.toFixed(2)} | Loudness: ${features.loudness.toFixed(1)} dB`,
    `Acousticness: ${features.acousticness.toFixed(2)} | Instrumentalness: ${features.instrumentalness.toFixed(2)} | Liveness: ${features.liveness.toFixed(2)} | Speechiness: ${features.speechiness.toFixed(2)}`,
    `URI: ${features.uri}`,
  ];
  appendSearchedLines(lines, features.searched);
  return lines;
}

/**
 * Format {@link Recommendations} in JSON or `--text` mode with full field parity (CL-11, D1, D3, D45, I1).
 *
 * @param recommendations - Normalized recommendations list.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Rendered output lines.
 */
export function formatRecommendationsLines(recommendations: Recommendations, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(recommendations)];
  if (recommendations.tracks.length === 0) return ["No recommendations"];
  const lines = [`Recommendations (${recommendations.tracks.length} tracks):`];
  recommendations.tracks.forEach((track, index) => {
    const artists = track.artists.join(", ");
    const duration = formatDurationMs(track.duration_ms);
    lines.push(`${index + 1}. ${track.name} - ${artists} (${track.album}, ${duration}) [id=${track.id}]`);
  });
  return lines;
}
