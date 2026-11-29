import type { ResolvedMatch } from "../shared/entity.ts";

/** Additional item types requested on playlist read endpoints so episodes are returned (D2, D33). */
export const PLAYLIST_ADDITIONAL_TYPES = "track,episode";

/** Allowed error codes returned by playlist verbs and ports. */
export type PlaylistErrorCode = "INVALID_ARGUMENT" | "NOT_FOUND" | "FORBIDDEN" | "API_ERROR" | "NETWORK_ERROR";

/** Structured error returned by playlist verbs and ports (D9, D13). */
export type PlaylistError = {
  /** CLI exit code (`1` args, `3` API, `4` network). */
  readonly exitCode: 1 | 3 | 4;
  /** Stable machine-readable error code. */
  readonly code: PlaylistErrorCode;
  /** Human-readable error message. */
  readonly message: string;
};

/** Resolution mode for a `<playlist>` argument (`read` allows search queries; `write` requires explicit ID/URI/URL) (D34). */
export type PlaylistTargetMode = "read" | "write";

/** Validated target playlist reference ready for lookup or search-then-act (D7, D34). */
export type PlaylistTarget =
  | { readonly kind: "id"; readonly id: string }
  | { readonly kind: "query"; readonly query: string };

/** Raw pagination inputs from CLI flags prior to strict validation. */
export type PlaylistPaginationInput = {
  /** Raw `--limit` flag value. */
  readonly limit?: string;
  /** Raw `--offset` flag value. */
  readonly offset?: string;
};

/** Validated pagination query parameters for playlist list and items endpoints (D13, D38). */
export type PlaylistPagination = {
  /** Validated page size (`1..50` for `playlist list`, `1..100` for `playlist items`). */
  readonly limit?: number;
  /** Validated zero-based pagination offset (`>= 0`). */
  readonly offset?: number;
};

/** Normalized playlist summary returned by `GET /me/playlists` (D1, D5, D6). */
export type PlaylistSummary = {
  /** Spotify playlist ID. */
  readonly id: string;
  /** Canonical Spotify playlist URI. */
  readonly uri: string;
  /** Playlist title. */
  readonly name: string;
  /** Playlist description (empty string when unset). */
  readonly description: string;
  /** Owner display name, falling back to owner user ID. */
  readonly owner: string;
  /** Whether the playlist is public (`null` if unspecified by Spotify). */
  readonly public: boolean | null;
  /** Whether the playlist is collaborative. */
  readonly collaborative: boolean;
  /** Total number of items in the playlist. */
  readonly total: number;
  /** Current Spotify playlist version snapshot ID. */
  readonly snapshot_id: string;
};

/** Normalized full playlist details returned by `GET /playlists/{id}` (D1, D5, D33, D34). */
export type Playlist = PlaylistSummary & {
  /** Total follower count. */
  readonly followers: number;
  /** Search-then-act resolution trace when resolved from a natural-language query (D10, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Discriminated payload for a single slot inside a playlist (D2, D32, D33, I2). */
export type PlaylistItemEntry =
  | {
      /** Music track entry. */
      readonly kind: "track";
      /** Spotify track ID. */
      readonly id: string;
      /** Canonical Spotify track URI. */
      readonly uri: string;
      /** Track title. */
      readonly name: string;
      /** Ordered artist names. */
      readonly artists: readonly string[];
      /** Album title. */
      readonly album: string;
      /** Track duration in milliseconds. */
      readonly duration_ms: number;
    }
  | {
      /** Podcast episode entry. */
      readonly kind: "episode";
      /** Spotify episode ID. */
      readonly id: string;
      /** Canonical Spotify episode URI. */
      readonly uri: string;
      /** Episode title. */
      readonly name: string;
      /** Parent podcast show name. */
      readonly show: string;
      /** Episode duration in milliseconds. */
      readonly duration_ms: number;
    }
  | {
      /** Local file track (`is_local: true`, no Spotify catalog ID). */
      readonly kind: "local";
      /** Spotify local URI (`spotify:local:...`). */
      readonly uri: string;
      /** Track title. */
      readonly name: string;
      /** Ordered artist names. */
      readonly artists: readonly string[];
      /** Album title. */
      readonly album: string;
      /** Track duration in milliseconds. */
      readonly duration_ms: number;
    }
  | {
      /** Unavailable or deleted slot (`item: null`). */
      readonly kind: "unavailable";
    };

/** Ordered 1-based playlist slot returned by `GET /playlists/{id}/items` (D2, D6, D32, D33). */
export type PlaylistItem = {
  /** Raw 1-based slot position in the playlist (`offset + index + 1`) (D32). */
  readonly position: number;
  /** ISO-8601 timestamp when the item was added, or `null`. */
  readonly added_at: string | null;
  /** User ID of who added the item, or `null`. */
  readonly added_by: string | null;
  /** Whether the slot references a local file. */
  readonly is_local: boolean;
  /** Typed item entry (`track`, `episode`, `local`, or `unavailable`). */
  readonly entry: PlaylistItemEntry;
};

/** Paginated list of the current user's playlists from `GET /me/playlists` (D1, D5, D38). */
export type PlaylistListPage = {
  /** Normalized playlists on this page. */
  readonly items: readonly PlaylistSummary[];
  /** Total number of playlists across all pages. */
  readonly total: number;
  /** Requested page size. */
  readonly limit: number;
  /** Zero-based offset of this page. */
  readonly offset: number;
};

/** Paginated list of items in a playlist from `GET /playlists/{id}/items` (D1, D5, D6, D32, D33). */
export type PlaylistItemsPage = {
  /** Normalized playlist items with raw 1-based slot numbers. */
  readonly items: readonly PlaylistItem[];
  /** Total number of slots in the playlist. */
  readonly total: number;
  /** Requested page size. */
  readonly limit: number;
  /** Zero-based offset of this page. */
  readonly offset: number;
  /** Search-then-act resolution trace when the playlist was resolved by query (D10, D34, I8). */
  readonly searched?: readonly ResolvedMatch[];
};
