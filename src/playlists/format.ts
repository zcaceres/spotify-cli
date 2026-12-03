import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";
import type { OutputMode } from "../shared/types.ts";
import type {
  Playlist,
  PlaylistError,
  PlaylistItem,
  PlaylistItemsPage,
  PlaylistListPage,
  PlaylistMutationResult,
  PlaylistSummary,
  PlaylistUpdateResult,
} from "./nouns.ts";

function formatVisibility(isPublic: boolean | null, collaborative: boolean): string {
  const visibility = isPublic === true ? "public" : isPublic === false ? "private" : "unknown";
  return collaborative ? `${visibility}, collaborative` : visibility;
}

function formatSummaryMatch(summary: ItemSummary): string {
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

function formatSearchedLines(searched: readonly ResolvedMatch[] | undefined): string[] {
  if (!searched || searched.length === 0) return [];
  return searched.map((entry) => `Searched: "${entry.query}" -> ${formatSummaryMatch(entry.match)}`);
}

function formatPlaylistSummaryRow(index: number, item: PlaylistSummary): string {
  const visibility = formatVisibility(item.public, item.collaborative);
  const descriptionSuffix = item.description !== "" ? ` — ${item.description}` : "";
  return `${index}. ${item.name} by ${item.owner} (${item.total} items, ${visibility}) [id=${item.id}, snapshot=${item.snapshot_id}]${descriptionSuffix}`;
}

function formatPlaylistItemRow(item: PlaylistItem): string {
  const addedSuffix = item.added_at !== null ? ` [added_at=${item.added_at}]` : "";
  const entry = item.entry;
  switch (entry.kind) {
    case "track": {
      const artists = entry.artists.join(", ");
      const albumSuffix = entry.album !== "" ? ` (${entry.album})` : "";
      return `${item.position}. ${entry.name} - ${artists}${albumSuffix}${addedSuffix}`;
    }
    case "episode":
      return `${item.position}. [episode] ${entry.name} - ${entry.show}${addedSuffix}`;
    case "local": {
      const artists = entry.artists.join(", ");
      const albumSuffix = entry.album !== "" ? ` (${entry.album})` : "";
      return `${item.position}. [local] ${entry.name} - ${artists}${albumSuffix}${addedSuffix}`;
    }
    case "unavailable":
      return `${item.position}. (unavailable)${addedSuffix}`;
    default:
      return entry satisfies never;
  }
}

/**
 * Format a {@link Playlist} in JSON or `--text` mode with full field parity (D1, I1).
 *
 * @param playlist - Normalized playlist payload.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Output lines to print.
 */
export function formatPlaylist(playlist: Playlist, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(playlist)];
  const vis = formatVisibility(playlist.public, playlist.collaborative);
  const lines: string[] = [`Playlist: ${playlist.name} by ${playlist.owner} (${playlist.uri})`];
  if (playlist.description !== "") {
    lines.push(`Description: ${playlist.description}`);
  }
  lines.push(
    `Details: ${playlist.total} items, ${playlist.followers} followers, ${vis}, snapshot=${playlist.snapshot_id}`,
  );
  lines.push(...formatSearchedLines(playlist.searched));
  return lines;
}

/**
 * Format a {@link PlaylistListPage} in JSON or `--text` mode with full field parity (D1, I1).
 *
 * @param page - Normalized playlist list page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Output lines to print.
 */
export function formatPlaylistList(page: PlaylistListPage, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.items.length === 0) {
    return page.total > 0
      ? [`No playlists on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`]
      : ["No playlists"];
  }
  const lines = page.items.map((item, idx) => formatPlaylistSummaryRow(page.offset + idx + 1, item));
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  lines.push(`Showing ${start}-${end} of ${page.total} playlists (offset=${page.offset}, limit=${page.limit})`);
  return lines;
}

/**
 * Format a {@link PlaylistItemsPage} in JSON or `--text` mode preserving raw 1-based slot numbers (D1, D32, I1).
 *
 * @param page - Normalized playlist items page.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Output lines to print.
 */
export function formatPlaylistItems(page: PlaylistItemsPage, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(page)];
  if (page.items.length === 0) {
    const emptyLine =
      page.total > 0
        ? `No items on this page (total=${page.total}, offset=${page.offset}, limit=${page.limit})`
        : "No items in playlist";
    return [emptyLine, ...formatSearchedLines(page.searched)];
  }
  const lines = page.items.map(formatPlaylistItemRow);
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  lines.push(`Showing ${start}-${end} of ${page.total} items (offset=${page.offset}, limit=${page.limit})`);
  lines.push(...formatSearchedLines(page.searched));
  return lines;
}

/**
 * Format a newly created {@link Playlist} in JSON or `--text` mode with full field parity (D1, D37, I1).
 *
 * @param playlist - Normalized created playlist payload.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Output lines to print.
 */
export function formatPlaylistCreated(playlist: Playlist, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(playlist)];
  const vis = formatVisibility(playlist.public, playlist.collaborative);
  const lines: string[] = [`Created playlist: ${playlist.name} by ${playlist.owner} (${playlist.uri})`];
  if (playlist.description !== "") {
    lines.push(`Description: ${playlist.description}`);
  }
  lines.push(
    `Details: ${playlist.total} items, ${playlist.followers} followers, ${vis}, snapshot=${playlist.snapshot_id}`,
  );
  return lines;
}

/**
 * Format a {@link PlaylistUpdateResult} in JSON or `--text` mode with full field parity (D1, D37, I1).
 *
 * @param result - Updated playlist fields payload.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Output lines to print.
 */
export function formatPlaylistUpdated(result: PlaylistUpdateResult, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(result)];
  const changes: string[] = [];
  if (result.name !== undefined) changes.push(`name="${result.name}"`);
  if (result.description !== undefined) changes.push(`description="${result.description}"`);
  if (result.public !== undefined) changes.push(`public=${result.public}`);
  if (result.collaborative !== undefined) changes.push(`collaborative=${result.collaborative}`);
  return [
    changes.length > 0 ? `Updated playlist ${result.id}: ${changes.join(", ")}` : `Updated playlist ${result.id}`,
  ];
}

/**
 * Format a {@link PlaylistMutationResult} (`added`, `replaced`, `removed`, `cleared`) in JSON or `--text` mode (D1, D12, I1, I8).
 *
 * @param result - Structured mutation outcome.
 * @param mode - Output mode (`"json"` or `"text"`).
 * @returns Output lines to print.
 */
export function formatPlaylistMutation(result: PlaylistMutationResult, mode: OutputMode): readonly string[] {
  if (mode === "json") return [JSON.stringify(result)];
  if (result.status === "cleared") {
    return [`Cleared playlist (snapshot=${result.snapshot_id})`];
  }
  const label =
    result.status === "added"
      ? "Added to playlist"
      : result.status === "replaced"
        ? "Replaced playlist items"
        : "Removed from playlist";
  const lines: string[] = [`${label} (${result.uris.length} items, snapshot=${result.snapshot_id}):`];
  if (result.items !== undefined && result.items.length > 0) {
    for (let i = 0; i < result.items.length; i++) {
      const item = result.items[i];
      if (item !== undefined) {
        lines.push(`${i + 1}. ${formatSummaryMatch(item)}`);
      }
    }
  } else if (result.uris.length <= 10) {
    for (let i = 0; i < result.uris.length; i++) {
      const uri = result.uris[i];
      if (uri !== undefined) {
        lines.push(`${i + 1}. ${uri}`);
      }
    }
  } else {
    lines.push(`${result.uris.length} URIs`);
  }
  lines.push(...formatSearchedLines(result.searched));
  return lines;
}

/**
 * Format a {@link PlaylistError} into harness error output (`[<exitCode>/<code] <message>`).
 *
 * @param error - Structured playlist error.
 * @returns Formatted error string.
 */
export function formatPlaylistError(error: PlaylistError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}
