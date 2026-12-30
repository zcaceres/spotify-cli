/**
 * Shared pure parsing and batch-partitioning helpers used across bounded contexts.
 *
 * @module
 */

const STRICT_INT_RE = /^-?\d+$/;

/**
 * Parse a strict base-10 safe integer string, rejecting floats, trailing characters, and unsafe integers (D13, I7).
 *
 * @param raw - Raw string candidate.
 * @returns Parsed integer or `undefined` if invalid.
 */
export function parseStrictInt(raw: string): number | undefined {
  if (!STRICT_INT_RE.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

/**
 * Parse lines from `--uris-file` or stdin `-`, trimming whitespace and skipping blank lines and `#` comments (D10, D13).
 *
 * @param content - Raw UTF-8 text content.
 * @returns Non-empty, non-comment input strings in order.
 */
export function parseBatchLines(content: string): readonly string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

/**
 * Partition an array into contiguous slices of at most `maxChunkSize` elements (D9, I5).
 *
 * @param items - Ordered elements to partition.
 * @param maxChunkSize - Maximum number of elements per chunk.
 * @returns Ordered array of non-empty chunks.
 */
export function chunkArray<T>(items: readonly T[], maxChunkSize: number): readonly (readonly T[])[] {
  const chunks: (readonly T[])[] = [];
  for (let i = 0; i < items.length; i += maxChunkSize) {
    chunks.push(items.slice(i, i + maxChunkSize));
  }
  return chunks;
}
