import { z } from "zod";
import { parseEntityReference, type ResolvedMatch } from "../shared/entity.ts";
import { err, ok, type Result } from "../shared/types.ts";
import {
  type CreatePlaylistInput,
  type CreatePlaylistRequest,
  PLAYLIST_MAX_URIS_PER_REQUEST,
  type Playlist,
  type PlaylistError,
  type PlaylistItem,
  type PlaylistItemEntry,
  type PlaylistItemsPage,
  type PlaylistItemType,
  type PlaylistListPage,
  type PlaylistPagination,
  type PlaylistPaginationInput,
  type PlaylistSummary,
  type PlaylistTarget,
  type PlaylistTargetMode,
  type ResolvedPlaylistItem,
  type UpdatePlaylistInput,
  type UpdatePlaylistRequest,
  type ValidatedPlaylistItemInput,
} from "./nouns.ts";

const STRICT_INT_RE = /^-?\d+$/;

const RawOwnerSchema = z.object({
  id: z.string(),
  display_name: z.string().nullable().optional(),
});

const RawCountSchema = z.object({
  total: z.number(),
});

const RawPlaylistSummarySchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  owner: RawOwnerSchema,
  public: z.boolean().nullable().optional(),
  collaborative: z.boolean(),
  snapshot_id: z.string(),
  items: RawCountSchema.optional(),
  tracks: RawCountSchema.optional(),
});

const RawPlaylistSchema = RawPlaylistSummarySchema.extend({
  followers: z.object({ total: z.number() }).optional(),
});

const RawPlaylistListSchema = z.object({
  items: z.array(RawPlaylistSummarySchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

const RawTrackEntrySchema = z.object({
  type: z.literal("track"),
  id: z.string().nullable().optional(),
  uri: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({ name: z.string() }),
  duration_ms: z.number(),
});

const RawEpisodeEntrySchema = z.object({
  type: z.literal("episode"),
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  show: z.object({ name: z.string() }),
  duration_ms: z.number(),
});

const RawPlaylistItemSchema = z.object({
  added_at: z.string().nullable().optional(),
  added_by: z.object({ id: z.string() }).nullable().optional(),
  is_local: z.boolean().optional(),
  item: z.unknown().nullable().optional(),
  track: z.unknown().nullable().optional(),
});

const RawPlaylistItemsPageSchema = z.object({
  items: z.array(RawPlaylistItemSchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

function invalidArgument(message: string): PlaylistError {
  return { exitCode: 1, code: "INVALID_ARGUMENT", message };
}

function apiError(message: string): PlaylistError {
  return { exitCode: 3, code: "API_ERROR", message };
}

function parseStrictInt(raw: string): number | undefined {
  if (!STRICT_INT_RE.test(raw)) return undefined;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) return undefined;
  return parsed;
}

function normalizeSummary(raw: z.infer<typeof RawPlaylistSummarySchema>): PlaylistSummary {
  return {
    id: raw.id,
    uri: raw.uri,
    name: raw.name,
    description: raw.description ?? "",
    owner: raw.owner.display_name ?? raw.owner.id,
    public: raw.public ?? null,
    collaborative: raw.collaborative,
    total: raw.items?.total ?? raw.tracks?.total ?? 0,
    snapshot_id: raw.snapshot_id,
  };
}

function normalizePlaylistItemEntry(rawItem: unknown, isLocal: boolean): Result<PlaylistItemEntry, PlaylistError> {
  if (rawItem === null || rawItem === undefined) {
    return ok({ kind: "unavailable" });
  }
  const episodeParsed = RawEpisodeEntrySchema.safeParse(rawItem);
  if (episodeParsed.success) {
    return ok({
      kind: "episode",
      id: episodeParsed.data.id,
      uri: episodeParsed.data.uri,
      name: episodeParsed.data.name,
      show: episodeParsed.data.show.name,
      duration_ms: episodeParsed.data.duration_ms,
    });
  }
  const trackParsed = RawTrackEntrySchema.safeParse(rawItem);
  if (trackParsed.success) {
    if (isLocal || !trackParsed.data.id) {
      return ok({
        kind: "local",
        uri: trackParsed.data.uri,
        name: trackParsed.data.name,
        artists: trackParsed.data.artists.map((a) => a.name),
        album: trackParsed.data.album.name,
        duration_ms: trackParsed.data.duration_ms,
      });
    }
    return ok({
      kind: "track",
      id: trackParsed.data.id,
      uri: trackParsed.data.uri,
      name: trackParsed.data.name,
      artists: trackParsed.data.artists.map((a) => a.name),
      album: trackParsed.data.album.name,
      duration_ms: trackParsed.data.duration_ms,
    });
  }
  return err(apiError("Invalid playlist items response from Spotify"));
}

/**
 * Validate a target `<playlist>` argument for read or write commands (D7, D34, I3).
 *
 * @param raw - Raw CLI target string (URI, legacy user playlist URI, share URL, 22-char ID, or query).
 * @param mode - `"read"` permits search-then-act queries; `"write"` requires an explicit playlist URI, URL, or ID.
 * @param usageOverride - Optional command-specific usage string shown when `raw` is missing or blank.
 * @returns Validated {@link PlaylistTarget} or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validatePlaylistTarget(
  raw: string | undefined,
  mode: PlaylistTargetMode,
  usageOverride?: string,
): Result<PlaylistTarget, PlaylistError> {
  const usage =
    usageOverride ??
    (mode === "read" ? "Usage: spotify playlist <id|uri|url|query>" : "Usage: spotify playlist <id|uri|url>");
  if (raw === undefined || raw.trim() === "") {
    return err(invalidArgument(usage));
  }

  const parsed = parseEntityReference(raw);
  if (!parsed.ok) {
    return err(invalidArgument(parsed.error));
  }

  const ref = parsed.value;
  switch (ref.kind) {
    case "uri":
      if (ref.type !== "playlist") {
        return err(invalidArgument(`Expected a playlist URI, got ${ref.type}`));
      }
      return ok({ kind: "id", id: ref.id });
    case "id":
      return ok({ kind: "id", id: ref.id });
    case "query":
      if (mode === "write") {
        return err(
          invalidArgument(
            `Playlist mutations require a playlist URI, URL, or 22-character ID (got query: "${ref.query}")`,
          ),
        );
      }
      return ok({ kind: "query", query: ref.query });
    default:
      return ref satisfies never;
  }
}

/**
 * Validate `--limit` and `--offset` flags strictly as base-10 integers within endpoint bounds (D13, D38, I7).
 *
 * @param input - Raw string flag values.
 * @param maxLimit - Upper inclusive limit (`50` for `playlist list`, `100` for `playlist items`).
 * @returns Validated {@link PlaylistPagination} or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validatePlaylistPagination(
  input: PlaylistPaginationInput,
  maxLimit: 50 | 100,
): Result<PlaylistPagination, PlaylistError> {
  let limit: number | undefined;
  if (input.limit !== undefined) {
    const parsed = parseStrictInt(input.limit);
    if (parsed === undefined || parsed < 1 || parsed > maxLimit) {
      return err(invalidArgument(`--limit must be an integer between 1 and ${maxLimit}`));
    }
    limit = parsed;
  }

  let offset: number | undefined;
  if (input.offset !== undefined) {
    const parsed = parseStrictInt(input.offset);
    if (parsed === undefined || parsed < 0) {
      return err(invalidArgument("--offset must be a non-negative integer"));
    }
    offset = parsed;
  }

  return ok({
    ...(limit !== undefined ? { limit } : {}),
    ...(offset !== undefined ? { offset } : {}),
  });
}

/**
 * Parse a raw `GET /playlists/{id}` Spotify response into a normalized {@link Playlist} (D5, D33, I2).
 *
 * @param raw - Untrusted JSON payload returned by Spotify.
 * @param searched - Optional search-then-act trace when the playlist was resolved by query.
 * @returns Normalized {@link Playlist} or `API_ERROR` {@link PlaylistError}.
 */
export function parsePlaylist(raw: unknown, searched?: readonly ResolvedMatch[]): Result<Playlist, PlaylistError> {
  const parsed = RawPlaylistSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiError("Invalid playlist response from Spotify"));
  }

  const summary = normalizeSummary(parsed.data);
  return ok({
    id: summary.id,
    uri: summary.uri,
    name: summary.name,
    description: summary.description,
    owner: summary.owner,
    public: summary.public,
    collaborative: summary.collaborative,
    followers: parsed.data.followers?.total ?? 0,
    total: summary.total,
    snapshot_id: summary.snapshot_id,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

/**
 * Parse a raw `GET /me/playlists` Spotify response into a normalized {@link PlaylistListPage} (D5, I2).
 *
 * @param raw - Untrusted JSON payload returned by Spotify.
 * @returns Normalized {@link PlaylistListPage} or `API_ERROR` {@link PlaylistError}.
 */
export function parsePlaylistList(raw: unknown): Result<PlaylistListPage, PlaylistError> {
  const parsed = RawPlaylistListSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiError("Invalid playlist list response from Spotify"));
  }

  return ok({
    items: parsed.data.items.map(normalizeSummary),
    total: parsed.data.total,
    limit: parsed.data.limit,
    offset: parsed.data.offset,
  });
}

/**
 * Parse a raw Feb 2026 `GET /playlists/{id}/items` Spotify response into a normalized {@link PlaylistItemsPage},
 * preserving raw 1-based slot numbers across tracks, episodes, local tracks, and unavailable entries (D2, D5, D32, D33, I2).
 *
 * @param raw - Untrusted JSON payload returned by Spotify.
 * @param searched - Optional search-then-act trace when the playlist was resolved by query.
 * @returns Normalized {@link PlaylistItemsPage} or `API_ERROR` {@link PlaylistError}.
 */
export function parsePlaylistItems(
  raw: unknown,
  searched?: readonly ResolvedMatch[],
): Result<PlaylistItemsPage, PlaylistError> {
  const parsed = RawPlaylistItemsPageSchema.safeParse(raw);
  if (!parsed.success) {
    return err(apiError("Invalid playlist items response from Spotify"));
  }

  const items: PlaylistItem[] = [];
  for (let i = 0; i < parsed.data.items.length; i++) {
    const slot = parsed.data.items[i];
    if (slot === undefined) continue;
    const isLocal = slot.is_local ?? false;
    const rawEntry = slot.item !== undefined ? slot.item : slot.track;
    const entryResult = normalizePlaylistItemEntry(rawEntry, isLocal);
    if (!entryResult.ok) return entryResult;
    items.push({
      position: parsed.data.offset + i + 1,
      added_at: slot.added_at ?? null,
      added_by: slot.added_by?.id ?? null,
      is_local: isLocal,
      entry: entryResult.value,
    });
  }

  return ok({
    items,
    total: parsed.data.total,
    limit: parsed.data.limit,
    offset: parsed.data.offset,
    ...(searched !== undefined && searched.length > 0 ? { searched } : {}),
  });
}

const CREATE_USAGE =
  "Usage: spotify playlist create <name> [--description <text>] [--public|--private] [--collaborative]";
const UPDATE_USAGE =
  "Usage: spotify playlist update <id|uri|url> [--name <text>] [--description <text>] [--public|--private] [--collaborative|--no-collaborative]";

/**
 * Validate `playlist create` inputs strictly client-side (D13, D37, I7).
 *
 * @param input - Raw playlist create CLI inputs.
 * @returns Validated {@link CreatePlaylistRequest} or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validateCreatePlaylist(input: CreatePlaylistInput): Result<CreatePlaylistRequest, PlaylistError> {
  const name = input.name?.trim();
  if (!name) {
    return err(invalidArgument(CREATE_USAGE));
  }
  const wantsPublic = input.public === true;
  const wantsPrivate = input.private === true;
  const wantsCollaborative = input.collaborative === true;

  if (wantsPublic && wantsPrivate) {
    return err(invalidArgument("Cannot specify both --public and --private"));
  }
  if (wantsPublic && wantsCollaborative) {
    return err(
      invalidArgument(
        "Cannot specify both --public and --collaborative (Spotify requires collaborative playlists to be private)",
      ),
    );
  }

  const description = input.description !== undefined && input.description !== "" ? input.description : undefined;
  const publicFlag = wantsPublic ? true : wantsPrivate || wantsCollaborative ? false : undefined;

  return ok({
    name,
    ...(description !== undefined ? { description } : {}),
    ...(publicFlag !== undefined ? { public: publicFlag } : {}),
    ...(wantsCollaborative ? { collaborative: true } : {}),
  });
}

/**
 * Validate `playlist update` target and metadata flags strictly client-side (D4, D13, D34, D37, I3, I7).
 *
 * @param input - Raw playlist update CLI inputs.
 * @returns Validated {@link UpdatePlaylistRequest} or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validateUpdatePlaylist(input: UpdatePlaylistInput): Result<UpdatePlaylistRequest, PlaylistError> {
  const targetResult = validatePlaylistTarget(input.target, "write", UPDATE_USAGE);
  if (!targetResult.ok) return targetResult;
  if (targetResult.value.kind !== "id") {
    return err(invalidArgument(UPDATE_USAGE));
  }

  const wantsPublic = input.public === true;
  const wantsPrivate = input.private === true;
  const wantsCollaborative = input.collaborative === true;
  const wantsNoCollaborative = input.noCollaborative === true;

  if (wantsPublic && wantsPrivate) {
    return err(invalidArgument("Cannot specify both --public and --private"));
  }
  if (wantsCollaborative && wantsNoCollaborative) {
    return err(invalidArgument("Cannot specify both --collaborative and --no-collaborative"));
  }
  if (wantsPublic && wantsCollaborative) {
    return err(
      invalidArgument(
        "Cannot specify both --public and --collaborative (Spotify requires collaborative playlists to be private)",
      ),
    );
  }

  if (input.name !== undefined && input.name.trim() === "") {
    return err(invalidArgument("Playlist --name cannot be empty"));
  }

  const name = input.name !== undefined ? input.name.trim() : undefined;
  const description = input.description;
  const publicFlag = wantsPublic ? true : wantsPrivate ? false : undefined;
  const collaborativeFlag = wantsCollaborative ? true : wantsNoCollaborative ? false : undefined;

  if (name === undefined && description === undefined && publicFlag === undefined && collaborativeFlag === undefined) {
    return err(
      invalidArgument(
        "At least one field must be provided: --name, --description, --public/--private, or --collaborative/--no-collaborative",
      ),
    );
  }

  return ok({
    id: targetResult.value.id,
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(publicFlag !== undefined ? { public: publicFlag } : {}),
    ...(collaborativeFlag !== undefined ? { collaborative: collaborativeFlag } : {}),
  });
}

/**
 * Parse lines from `--uris-file` or stdin `-`, trimming whitespace and skipping blank lines and `#` comments (D10, D38).
 *
 * @param content - Raw UTF-8 text content.
 * @returns Non-empty, non-comment input strings.
 */
export function parseBatchLines(content: string): readonly string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

/**
 * Validate optional `--type` flag for playlist item mutations (default `"track"`, D33).
 *
 * @param raw - Raw `--type` flag string if provided.
 * @returns Validated {@link PlaylistItemType} or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validatePlaylistItemType(raw: string | undefined): Result<PlaylistItemType, PlaylistError> {
  if (raw === undefined) return ok("track");
  if (raw === "track" || raw === "episode") return ok(raw);
  return err(invalidArgument(`Invalid --type for playlist items: ${raw}. Must be track or episode`));
}

/**
 * Validate optional `--position` insertion index strictly as a non-negative base-10 integer (D13, D36, I7).
 *
 * @param raw - Raw `--position` flag string if provided.
 * @returns Validated non-negative integer (`undefined` when omitted) or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validateInsertPosition(raw: string | undefined): Result<number | undefined, PlaylistError> {
  if (raw === undefined) return ok(undefined);
  const parsed = parseStrictInt(raw);
  if (parsed === undefined || parsed < 0) {
    return err(invalidArgument("--position must be a non-negative integer"));
  }
  return ok(parsed);
}

/**
 * Parse and validate raw item inputs for `playlist add`, `playlist replace`, and `playlist remove` (D7, D33, I3).
 *
 * @param rawItems - Combined item inputs from positional args, `--uris-file`, and stdin `-`.
 * @param defaultType - Default entity type (`track` or `episode`) applied to bare IDs and search queries.
 * @returns Validated {@link ValidatedPlaylistItemInput} list or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function validatePlaylistItemInputs(
  rawItems: readonly string[],
  defaultType: PlaylistItemType,
): Result<readonly ValidatedPlaylistItemInput[], PlaylistError> {
  const out: ValidatedPlaylistItemInput[] = [];
  for (const raw of rawItems) {
    const parsed = parseEntityReference(raw);
    if (!parsed.ok) return err(invalidArgument(parsed.error));
    const ref = parsed.value;
    switch (ref.kind) {
      case "uri":
        if (ref.type !== "track" && ref.type !== "episode") {
          return err(invalidArgument(`Playlist items only support track and episode URIs, got ${ref.type}`));
        }
        out.push({ kind: "uri", type: ref.type, id: ref.id, uri: ref.uri });
        break;
      case "id":
        out.push({ kind: "uri", type: defaultType, id: ref.id, uri: `spotify:${defaultType}:${ref.id}` });
        break;
      case "query":
        out.push({ kind: "query", type: defaultType, query: ref.query });
        break;
      default:
        return ref satisfies never;
    }
  }
  return ok(out);
}

/**
 * Split a list of URIs into ordered chunks of at most `maxChunkSize` (`100` by default) (D9, D35, D36, I5).
 *
 * @param uris - Ordered Spotify URIs to partition.
 * @param maxChunkSize - Maximum URIs per chunk (defaults to {@link PLAYLIST_MAX_URIS_PER_REQUEST}).
 * @returns Ordered array of non-empty URI chunks.
 */
export function chunkPlaylistUris(
  uris: readonly string[],
  maxChunkSize: number = PLAYLIST_MAX_URIS_PER_REQUEST,
): readonly (readonly string[])[] {
  const chunks: (readonly string[])[] = [];
  for (let i = 0; i < uris.length; i += maxChunkSize) {
    chunks.push(uris.slice(i, i + maxChunkSize));
  }
  return chunks;
}

/**
 * Parse repeatable, comma-separated 1-based `--index` values strictly as positive base-10 integers (D13, D36, I7).
 *
 * @param rawValues - Raw `--index` flag values (e.g. `["1,3", "5"]`).
 * @returns Ordered positive 1-based slot numbers or `INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function parseRemoveIndices(rawValues: readonly string[]): Result<readonly number[], PlaylistError> {
  const indices: number[] = [];
  for (const raw of rawValues) {
    for (const piece of raw.split(",")) {
      const trimmed = piece.trim();
      const parsed = parseStrictInt(trimmed);
      if (parsed === undefined || parsed < 1) {
        return err(invalidArgument(`Invalid --index value: "${trimmed}" (must be a positive 1-based integer)`));
      }
      indices.push(parsed);
    }
  }
  return ok(indices);
}

/**
 * Resolve `--match` filters and raw 1-based `--index` selectors against a playlist's full item list (D32, D36).
 *
 * @param allItems - Complete raw playlist slots with 1-based `position` values.
 * @param matchValues - Case-insensitive substring filters matched against track name/artists or episode name/show.
 * @param indices - Validated 1-based raw slot positions.
 * @returns Matched {@link ResolvedPlaylistItem} entries or `NOT_FOUND`/`INVALID_ARGUMENT` {@link PlaylistError}.
 */
export function selectItemsToRemove(
  allItems: readonly PlaylistItem[],
  matchValues: readonly string[],
  indices: readonly number[],
): Result<readonly ResolvedPlaylistItem[], PlaylistError> {
  const selected: ResolvedPlaylistItem[] = [];

  for (const match of matchValues) {
    const trimmed = match.trim();
    if (trimmed === "") {
      return err(invalidArgument("--match cannot be empty"));
    }
    const searchQuery = trimmed.toLowerCase();
    const matches: ResolvedPlaylistItem[] = [];
    for (const slot of allItems) {
      const entry = slot.entry;
      switch (entry.kind) {
        case "track": {
          const searchableText = `${entry.name} ${entry.artists.join(", ")}`.toLowerCase();
          if (searchableText.includes(searchQuery)) {
            matches.push({ type: "track", id: entry.id, uri: entry.uri });
          }
          break;
        }
        case "episode": {
          const searchableText = `${entry.name} ${entry.show}`.toLowerCase();
          if (searchableText.includes(searchQuery)) {
            matches.push({ type: "episode", id: entry.id, uri: entry.uri });
          }
          break;
        }
        case "local":
        case "unavailable":
          break;
        default:
          return entry satisfies never;
      }
    }
    if (matches.length === 0) {
      return err({ exitCode: 3, code: "NOT_FOUND", message: `No items matching "${match}" found in playlist` });
    }
    selected.push(...matches);
  }

  for (const idx of indices) {
    if (idx < 1 || idx > allItems.length) {
      return err(invalidArgument(`Invalid index ${idx}: playlist has ${allItems.length} items (1-based)`));
    }
    const slot = allItems[idx - 1];
    if (slot === undefined) {
      return err(invalidArgument(`Invalid index ${idx}: playlist has ${allItems.length} items (1-based)`));
    }
    const entry = slot.entry;
    switch (entry.kind) {
      case "track":
        selected.push({ type: "track", id: entry.id, uri: entry.uri });
        break;
      case "episode":
        selected.push({ type: "episode", id: entry.id, uri: entry.uri });
        break;
      case "unavailable":
        return err(invalidArgument(`Cannot remove slot ${idx}: item is unavailable and has no Spotify URI`));
      case "local":
        return err(invalidArgument(`Cannot remove slot ${idx}: local tracks cannot be removed by Spotify URI`));
      default:
        return entry satisfies never;
    }
  }

  return ok(selected);
}

/**
 * Deduplicate resolved playlist items by canonical URI while preserving first-seen order (D36).
 *
 * @param items - Resolved items (may contain duplicate URIs).
 * @returns Deduplicated ordered items.
 */
export function dedupeResolvedPlaylistItems(items: readonly ResolvedPlaylistItem[]): readonly ResolvedPlaylistItem[] {
  const seen = new Set<string>();
  const out: ResolvedPlaylistItem[] = [];
  for (const item of items) {
    if (seen.has(item.uri)) continue;
    seen.add(item.uri);
    out.push(item);
  }
  return out;
}
