import { err, ok, type Result } from "./types.ts";

/** Supported Spotify catalog entity types (D2, D7). */
export type EntityType = "track" | "album" | "artist" | "playlist" | "show" | "episode" | "audiobook";

const ENTITY_TYPES: readonly EntityType[] = ["track", "album", "artist", "playlist", "show", "episode", "audiobook"];

function isEntityType(value: string): value is EntityType {
  return ENTITY_TYPES.some((t) => t === value);
}

/** Parsed Spotify CLI input reference classified as URI, bare 22-char ID, or search query (D7, D10). */
export type EntityReference =
  | { readonly kind: "uri"; readonly type: EntityType; readonly id: string; readonly uri: string }
  | { readonly kind: "id"; readonly id: string }
  | { readonly kind: "query"; readonly query: string };

/** Normalized human/agent-readable metadata summary for catalog items (D5, D8, D12). */
export type ItemSummary =
  | {
      readonly type: "track";
      readonly id: string;
      readonly name: string;
      readonly artist: string;
      readonly album: string;
    }
  | { readonly type: "episode"; readonly id: string; readonly name: string; readonly show: string }
  | { readonly type: "album"; readonly id: string; readonly name: string; readonly artist: string }
  | { readonly type: "artist"; readonly id: string; readonly name: string }
  | { readonly type: "playlist"; readonly id: string; readonly name: string; readonly owner: string }
  | { readonly type: "show"; readonly id: string; readonly name: string; readonly publisher: string }
  | { readonly type: "audiobook"; readonly id: string; readonly name: string; readonly authors: string };

/** Top catalog match resolved via search-then-act (D7, D10, D12). */
export type ResolvedMatch = {
  /** Original search query supplied by the caller. */
  readonly query: string;
  /** Matched catalog item summary. */
  readonly match: ItemSummary;
};

const CANONICAL_URI_RE = /^spotify:([a-z]+):([A-Za-z0-9]+)$/;
const LEGACY_PLAYLIST_URI_RE = /^spotify:user:[^:]+:playlist:([A-Za-z0-9]+)$/;
const BARE_ID_RE = /^[A-Za-z0-9]{22}$/;
const SHARE_URL_PATH_RE = /^\/(?:intl-[a-z]{2,3}\/)?([a-z]+)\/([A-Za-z0-9]+)\/?$/;

function parseShareUrl(trimmed: string): EntityReference | undefined {
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.hostname !== "open.spotify.com" ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return undefined;
  }
  const pathMatch = SHARE_URL_PATH_RE.exec(url.pathname);
  if (pathMatch?.[1] && pathMatch[2] && isEntityType(pathMatch[1])) {
    const type = pathMatch[1];
    const id = pathMatch[2];
    return { kind: "uri", type, id, uri: `spotify:${type}:${id}` };
  }
  return undefined;
}

/**
 * Parse a raw CLI entity input into a typed {@link EntityReference} at the edge (D5, D7, I3).
 *
 * - Accepts `spotify:<type>:<id>`, legacy `spotify:user:<user>:playlist:<id>` (normalized to
 *   `spotify:playlist:<id>`), `https://open.spotify.com/<type>/<id>` share URLs, 22-character base-62 bare IDs,
 *   and natural-language search queries.
 * - Rejects empty inputs, malformed `spotify:` URIs, and malformed `open.spotify.com` URLs so invalid identifiers
 *   never silently fall through to search.
 *
 * @param raw - Raw user input string.
 * @returns Parsed {@link EntityReference} or human-readable validation error message.
 */
export function parseEntityReference(raw: string): Result<EntityReference, string> {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return err("Input cannot be empty");
  }

  const legacyMatch = LEGACY_PLAYLIST_URI_RE.exec(trimmed);
  if (legacyMatch?.[1]) {
    const id = legacyMatch[1];
    return ok({ kind: "uri", type: "playlist", id, uri: `spotify:playlist:${id}` });
  }

  const uriMatch = CANONICAL_URI_RE.exec(trimmed);
  if (uriMatch?.[1] && uriMatch[2] && isEntityType(uriMatch[1])) {
    return ok({ kind: "uri", type: uriMatch[1], id: uriMatch[2], uri: trimmed });
  }

  if (trimmed.startsWith("spotify:")) {
    return err(`Malformed Spotify URI: ${trimmed}`);
  }

  if (/^https?:\/\/open\.spotify\.com\b/i.test(trimmed)) {
    const parsedUrl = parseShareUrl(trimmed);
    if (parsedUrl !== undefined) {
      return ok(parsedUrl);
    }
    return err(`Malformed Spotify URL: ${trimmed}`);
  }

  if (BARE_ID_RE.test(trimmed)) {
    return ok({ kind: "id", id: trimmed });
  }

  return ok({ kind: "query", query: trimmed });
}
