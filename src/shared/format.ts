/**
 * Shared pure text-formatting helpers for shared-kernel {@link ItemSummary} values and mutation item listings.
 *
 * @module
 */

import type { ItemSummary } from "./entity.ts";

/** Maximum number of unenriched URIs printed individually before collapsing to `<N> URIs` in `--text` mode. */
export const MAX_INLINE_UNENRICHED_URIS = 10;

/**
 * Format a shared-kernel {@link ItemSummary} into a single human-readable line (D1, D12, I1).
 *
 * @param summary - Normalized item summary.
 * @returns Formatted single-line summary string.
 */
export function formatItemSummary(summary: ItemSummary): string {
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
 * Format enriched mutation {@link ItemSummary} lines, falling back to inline URIs (up to
 * {@link MAX_INLINE_UNENRICHED_URIS}) or a count summary when enrichment is unavailable (D12, I8).
 *
 * @param items - Optional best-effort enriched item summaries.
 * @param uris - Canonical Spotify URIs mutated by the command.
 * @returns Formatted body lines for `--text` mutation output.
 */
export function formatMutationItemLines(
  items: readonly ItemSummary[] | undefined,
  uris: readonly string[],
): readonly string[] {
  const lines: string[] = [];
  if (items !== undefined && items.length > 0) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item !== undefined) {
        lines.push(`${i + 1}. ${formatItemSummary(item)}`);
      }
    }
  } else if (uris.length <= MAX_INLINE_UNENRICHED_URIS) {
    for (let i = 0; i < uris.length; i++) {
      const uri = uris[i];
      if (uri !== undefined) {
        lines.push(`${i + 1}. ${uri}`);
      }
    }
  } else {
    lines.push(`${uris.length} URIs`);
  }
  return lines;
}
