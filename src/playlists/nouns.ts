import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";

/** Additional item types requested on playlist read endpoints so episodes are returned (D2, D33). */
export const PLAYLIST_ADDITIONAL_TYPES = "track,episode";

/** Maximum number of item URIs Spotify accepts per `/playlists/{id}/items` mutation request (D9, D35, D36, I5). */
export const PLAYLIST_MAX_URIS_PER_REQUEST = 100;

/** Allowed error codes returned by playlist verbs and ports. */
export type PlaylistErrorCode =
  | "INVALID_ARGUMENT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "RATE_LIMITED"
  | "API_ERROR"
  | "NETWORK_ERROR";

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

/** Normalized playlist summary returned by `GET /me/playlists` (D1, D5, D6, D39). */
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

/** Discriminated payload for a single slot inside a playlist (D2, D32, D33, D39, I2). */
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

/** Raw CLI inputs for `playlist create` prior to validation (D37). */
export type CreatePlaylistInput = {
  /** Raw playlist title. */
  readonly name?: string;
  /** Optional raw description text. */
  readonly description?: string;
  /** Whether `--public` was passed. */
  readonly public?: boolean;
  /** Whether `--private` was passed. */
  readonly private?: boolean;
  /** Whether `--collaborative` was passed. */
  readonly collaborative?: boolean;
};

/** Validated request payload for `POST /me/playlists` (D37). */
export type CreatePlaylistRequest = {
  /** Non-empty playlist title. */
  readonly name: string;
  /** Optional non-empty description. */
  readonly description?: string;
  /** Explicit visibility (`false` automatically when `collaborative: true`). */
  readonly public?: boolean;
  /** Explicit collaborative flag. */
  readonly collaborative?: boolean;
};

/** Raw CLI inputs for `playlist update` prior to validation (D4, D34, D37). */
export type UpdatePlaylistInput = {
  /** Raw target playlist reference (URI, legacy URI, share URL, or 22-char ID). */
  readonly target?: string;
  /** Optional new playlist title. */
  readonly name?: string;
  /** Optional new description (`""` clears the description). */
  readonly description?: string;
  /** Whether `--public` was passed. */
  readonly public?: boolean;
  /** Whether `--private` was passed. */
  readonly private?: boolean;
  /** Whether `--collaborative` was passed. */
  readonly collaborative?: boolean;
  /** Whether `--no-collaborative` was passed. */
  readonly noCollaborative?: boolean;
};

/** Validated request payload for `PUT /playlists/{id}` (D34, D37). */
export type UpdatePlaylistRequest = {
  /** Target Spotify playlist ID. */
  readonly id: string;
  /** Optional new playlist title. */
  readonly name?: string;
  /** Optional new description (`""` clears). */
  readonly description?: string;
  /** Optional updated public visibility. */
  readonly public?: boolean;
  /** Optional updated collaborative flag. */
  readonly collaborative?: boolean;
};

/** Structured CLI output for `playlist update` (D1, D37, I1). */
export type PlaylistUpdateResult = UpdatePlaylistRequest;

/** Entity types permitted in playlist item mutations (D33). */
export type PlaylistItemType = "track" | "episode";

/** Validated playlist item input before search resolution (D7, D33, I3). */
export type ValidatedPlaylistItemInput =
  | {
      /** Already resolved canonical track or episode URI. */
      readonly kind: "uri";
      /** Item entity type (`track` or `episode`). */
      readonly type: PlaylistItemType;
      /** Spotify item ID. */
      readonly id: string;
      /** Canonical Spotify URI. */
      readonly uri: string;
    }
  | {
      /** Natural-language search query to resolve via search-then-act. */
      readonly kind: "query";
      /** Target entity type (`track` or `episode`). */
      readonly type: PlaylistItemType;
      /** Trimmed search query text. */
      readonly query: string;
    };

/** Resolved playlist item ready for mutation and optional enrichment (D12, D33, D36). */
export type ResolvedPlaylistItem = {
  /** Item entity type (`track` or `episode`). */
  readonly type: PlaylistItemType;
  /** Spotify item ID. */
  readonly id: string;
  /** Canonical Spotify URI. */
  readonly uri: string;
  /** Optional pre-resolved summary (populated during search-then-act). */
  readonly summary?: ItemSummary;
};

/** Snapshot response returned by Spotify's playlist item mutation endpoints. */
export type PlaylistSnapshotResponse = {
  /** New playlist snapshot ID after the mutation. */
  readonly snapshot_id: string;
};

/** Structured CLI output for `playlist add`, `playlist replace`, and `playlist remove` (D1, D12, D35, D36, I1, I8). */
export type PlaylistMutationResult =
  | {
      /** Mutation outcome (`added`, `replaced`, or `removed`). */
      readonly status: "added" | "replaced" | "removed";
      /** Final Spotify playlist snapshot ID after all chunks complete. */
      readonly snapshot_id: string;
      /** Ordered list of mutated Spotify URIs. */
      readonly uris: readonly string[];
      /** Best-effort enriched item summaries when available. */
      readonly items?: readonly ItemSummary[];
      /** Search-then-act traces for any inputs resolved via catalog search. */
      readonly searched?: readonly ResolvedMatch[];
    }
  | {
      /** Playlist cleared outcome (`playlist replace --clear`). */
      readonly status: "cleared";
      /** Final Spotify playlist snapshot ID after clearing. */
      readonly snapshot_id: string;
    };
