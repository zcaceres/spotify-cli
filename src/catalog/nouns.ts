import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";

/** Maximum number of items Spotify accepts per `GET /search`, saved list, or catalog page (D44). */
export const CATALOG_MAX_PAGE_LIMIT = 50;

/** Maximum number of URIs Spotify accepts per `/me/library` mutation request (D43, I5). */
export const LIBRARY_MAX_URIS_PER_REQUEST = 40;

/** Catalog entity types supported by single-item lookups and `/me/library` operations (D2, D40, D41). */
export type CatalogEntityType = "track" | "album" | "artist" | "show" | "episode" | "audiobook";

/** All entity types accepted by `spotify search --type` (D40, D44). */
export type SearchType = CatalogEntityType | "playlist";

/** Valid `--include-groups` values on `artist albums` (D44). */
export type ArtistAlbumGroup = "album" | "single" | "appears_on" | "compilation";

/** Allowed error codes returned by catalog & library verbs and ports (D3, D9, D13, D16). */
export type CatalogErrorCode =
  | "INVALID_ARGUMENT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "RATE_LIMITED"
  | "DEPRECATED"
  | "API_ERROR"
  | "NETWORK_ERROR";

/** Structured error returned by catalog & library verbs and ports (D9, D13). */
export type CatalogError = {
  /** CLI exit code (`1` args, `3` API, `4` network). */
  readonly exitCode: 1 | 3 | 4;
  /** Stable machine-readable error code. */
  readonly code: CatalogErrorCode;
  /** Human-readable error message. */
  readonly message: string;
};

/** Validated catalog target reference ready for direct lookup or search-then-act (D7, D42). */
export type CatalogTarget =
  | { readonly kind: "id"; readonly id: string }
  | { readonly kind: "query"; readonly query: string };

/** Raw pagination inputs from CLI flags prior to strict validation (D13, D44). */
export type RawCatalogPagination = {
  /** Optional `--limit` flag value. */
  readonly limit?: string;
  /** Optional `--offset` flag value. */
  readonly offset?: string;
};

/** Validated pagination options for catalog reads (D44). */
export type CatalogPagination = {
  /** Validated page size. */
  readonly limit?: number;
  /** Validated 0-based page offset. */
  readonly offset?: number;
};

/** Raw inputs for `spotify search` prior to validation. */
export type RawSearchInput = {
  /** Search query text. */
  readonly query?: string;
  /** Optional comma-separated `--type` flag value. */
  readonly type?: string;
  /** Optional `--limit` flag value. */
  readonly limit?: string;
  /** Optional `--offset` flag value. */
  readonly offset?: string;
};

/** Validated search parameters ready for `GET /search` (D40, D44). */
export type SearchInput = {
  /** Non-empty trimmed search query. */
  readonly query: string;
  /** Deduplicated valid search types (defaults to `["track"]`). */
  readonly types: readonly SearchType[];
  /** Optional validated page size (`1..50`). */
  readonly limit?: number;
  /** Optional validated offset (`>= 0`). */
  readonly offset?: number;
};

/** Raw inputs for `spotify track find` prior to validation. */
export type RawTrackFindInput = {
  /** Required `--title` flag value. */
  readonly title?: string;
  /** Required `--artist` flag value. */
  readonly artist?: string;
};

/** Validated `track find` input with escaped Spotify filter query (D44). */
export type TrackFindInput = {
  /** Trimmed track title. */
  readonly title: string;
  /** Trimmed artist name. */
  readonly artist: string;
  /** Escaped Spotify `track:"..." artist:"..."` search query. */
  readonly query: string;
};

/** Generic paginated list returned by catalog endpoints (D5, I1). */
export type CatalogPage<T> = {
  /** Items on the current page. */
  readonly items: readonly T[];
  /** Total items reported by Spotify. */
  readonly total: number;
  /** Page size reported by Spotify. */
  readonly limit: number;
  /** Offset reported by Spotify. */
  readonly offset: number;
  /** Search-then-act trace when parent entity was resolved by query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Normalized Track returned by `GET /tracks/{id}` or `track find` (D2, D5, D42, D44). */
export type CatalogTrack = {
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
  /** Whether the track is marked explicit. */
  readonly explicit: boolean;
  /** 1-based track number within the disc, when provided. */
  readonly track_number?: number;
  /** 1-based disc number, when provided. */
  readonly disc_number?: number;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Normalized Album returned by `GET /albums/{id}` (D2, D5, D42). */
export type CatalogAlbum = {
  /** Spotify album ID. */
  readonly id: string;
  /** Canonical Spotify album URI. */
  readonly uri: string;
  /** Album title. */
  readonly name: string;
  /** Ordered artist names. */
  readonly artists: readonly string[];
  /** Album type (`album`, `single`, `compilation`). */
  readonly album_type: string;
  /** Release date string (`YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). */
  readonly release_date: string;
  /** Total tracks on the album. */
  readonly total_tracks: number;
  /** Record label, when provided. */
  readonly label?: string;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Simplified track row returned by `GET /albums/{id}/tracks` (D2, D5). */
export type CatalogAlbumTrack = {
  /** Spotify track ID. */
  readonly id: string;
  /** Canonical Spotify track URI. */
  readonly uri: string;
  /** Track title. */
  readonly name: string;
  /** Ordered artist names. */
  readonly artists: readonly string[];
  /** Track duration in milliseconds. */
  readonly duration_ms: number;
  /** 1-based track number within the disc. */
  readonly track_number: number;
  /** 1-based disc number. */
  readonly disc_number: number;
  /** Whether the track is marked explicit. */
  readonly explicit: boolean;
};

/** Normalized Artist returned by `GET /artists/{id}` (D2, D5, D41, D42). */
export type CatalogArtist = {
  /** Spotify artist ID. */
  readonly id: string;
  /** Canonical Spotify artist URI. */
  readonly uri: string;
  /** Artist display name. */
  readonly name: string;
  /** Genre tags associated with the artist. */
  readonly genres: readonly string[];
  /** Total follower count. */
  readonly followers: number;
  /** Spotify popularity score (`0..100`), when provided. */
  readonly popularity?: number;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Simplified album row returned by `GET /artists/{id}/albums` (D2, D5, D41). */
export type CatalogArtistAlbum = {
  /** Spotify album ID. */
  readonly id: string;
  /** Canonical Spotify album URI. */
  readonly uri: string;
  /** Album title. */
  readonly name: string;
  /** Ordered artist names. */
  readonly artists: readonly string[];
  /** Album type (`album`, `single`, `compilation`). */
  readonly album_type: string;
  /** Release date string. */
  readonly release_date: string;
  /** Total tracks on the album. */
  readonly total_tracks: number;
};

/** Normalized Show returned by `GET /shows/{id}` (D2, D5, D40, D42). */
export type CatalogShow = {
  /** Spotify show ID. */
  readonly id: string;
  /** Canonical Spotify show URI. */
  readonly uri: string;
  /** Show title. */
  readonly name: string;
  /** Show publisher name. */
  readonly publisher: string;
  /** Show description (empty string when unset). */
  readonly description: string;
  /** Total episodes published in the show. */
  readonly total_episodes: number;
  /** Whether the show contains explicit content. */
  readonly explicit: boolean;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Normalized Episode returned by `GET /episodes/{id}` or `GET /shows/{id}/episodes` (D2, D5, D40, D42). */
export type CatalogEpisode = {
  /** Spotify episode ID. */
  readonly id: string;
  /** Canonical Spotify episode URI. */
  readonly uri: string;
  /** Episode title. */
  readonly name: string;
  /** Parent show name (present on `GET /episodes/{id}`, omitted on simplified show episode lists). */
  readonly show?: string;
  /** Episode description (empty string when unset). */
  readonly description: string;
  /** Episode duration in milliseconds. */
  readonly duration_ms: number;
  /** Release date string (`YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). */
  readonly release_date: string;
  /** Whether the episode contains explicit content. */
  readonly explicit: boolean;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Normalized Audiobook returned by `GET /audiobooks/{id}` (D2, D5, D40, D42). */
export type CatalogAudiobook = {
  /** Spotify audiobook ID. */
  readonly id: string;
  /** Canonical Spotify audiobook URI. */
  readonly uri: string;
  /** Audiobook title. */
  readonly name: string;
  /** Ordered author names. */
  readonly authors: readonly string[];
  /** Ordered narrator names. */
  readonly narrators: readonly string[];
  /** Publisher name. */
  readonly publisher: string;
  /** Audiobook description (empty string when unset). */
  readonly description: string;
  /** Total chapters in the audiobook. */
  readonly total_chapters: number;
  /** Whether the audiobook contains explicit content. */
  readonly explicit: boolean;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Ordered Chapter of an Audiobook returned by `GET /audiobooks/{id}/chapters` (D2, D5, D40, D45). */
export type Chapter = {
  /** Spotify chapter ID. */
  readonly id: string;
  /** Canonical Spotify chapter URI. */
  readonly uri: string;
  /** Chapter title. */
  readonly name: string;
  /** 1-based chapter number. */
  readonly chapter_number: number;
  /** Chapter description (empty string when unset). */
  readonly description: string;
  /** Chapter duration in milliseconds. */
  readonly duration_ms: number;
  /** Release date string (`YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). */
  readonly release_date: string;
  /** Whether the chapter contains explicit content. */
  readonly explicit: boolean;
};

/** Track match inside {@link SearchResults} (D45). */
export type SearchTrack = {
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
  /** Duration in milliseconds. */
  readonly duration_ms: number;
};

/** Album match inside {@link SearchResults} (D45). */
export type SearchAlbum = {
  /** Spotify album ID. */
  readonly id: string;
  /** Canonical Spotify album URI. */
  readonly uri: string;
  /** Album title. */
  readonly name: string;
  /** Ordered artist names. */
  readonly artists: readonly string[];
  /** Release date string. */
  readonly release_date: string;
  /** Total tracks on the album. */
  readonly total_tracks: number;
};

/** Artist match inside {@link SearchResults} (D45). */
export type SearchArtist = {
  /** Spotify artist ID. */
  readonly id: string;
  /** Canonical Spotify artist URI. */
  readonly uri: string;
  /** Artist display name. */
  readonly name: string;
  /** Genre tags. */
  readonly genres: readonly string[];
  /** Total follower count. */
  readonly followers: number;
};

/** Playlist match inside {@link SearchResults} (D45). */
export type SearchPlaylist = {
  /** Spotify playlist ID. */
  readonly id: string;
  /** Canonical Spotify playlist URI. */
  readonly uri: string;
  /** Playlist title. */
  readonly name: string;
  /** Owner display name or user ID. */
  readonly owner: string;
  /** Total items in the playlist. */
  readonly total: number;
};

/** Show match inside {@link SearchResults} (D45). */
export type SearchShow = {
  /** Spotify show ID. */
  readonly id: string;
  /** Canonical Spotify show URI. */
  readonly uri: string;
  /** Show title. */
  readonly name: string;
  /** Show publisher. */
  readonly publisher: string;
  /** Total episodes in the show. */
  readonly total_episodes: number;
};

/** Episode match inside {@link SearchResults} (D45). */
export type SearchEpisode = {
  /** Spotify episode ID. */
  readonly id: string;
  /** Canonical Spotify episode URI. */
  readonly uri: string;
  /** Episode title. */
  readonly name: string;
  /** Parent show name (or `"unknown"` when omitted in search). */
  readonly show: string;
  /** Episode duration in milliseconds. */
  readonly duration_ms: number;
  /** Episode release date string. */
  readonly release_date: string;
};

/** Audiobook match inside {@link SearchResults} (D40, D45). */
export type SearchAudiobook = {
  /** Spotify audiobook ID. */
  readonly id: string;
  /** Canonical Spotify audiobook URI. */
  readonly uri: string;
  /** Audiobook title. */
  readonly name: string;
  /** Ordered author names. */
  readonly authors: readonly string[];
  /** Total chapters in the audiobook. */
  readonly total_chapters: number;
};

/** Typed multi-bucket results returned by `spotify search` with Spotify `null` slots removed (D5, D44, D45, I2). */
export type SearchResults = {
  /** Original trimmed search query. */
  readonly query: string;
  /** Ordered search types requested. */
  readonly types: readonly SearchType[];
  /** Track matches when `"track"` was requested. */
  readonly tracks?: CatalogPage<SearchTrack>;
  /** Album matches when `"album"` was requested. */
  readonly albums?: CatalogPage<SearchAlbum>;
  /** Artist matches when `"artist"` was requested. */
  readonly artists?: CatalogPage<SearchArtist>;
  /** Playlist matches when `"playlist"` was requested. */
  readonly playlists?: CatalogPage<SearchPlaylist>;
  /** Show matches when `"show"` was requested. */
  readonly shows?: CatalogPage<SearchShow>;
  /** Episode matches when `"episode"` was requested. */
  readonly episodes?: CatalogPage<SearchEpisode>;
  /** Audiobook matches when `"audiobook"` was requested. */
  readonly audiobooks?: CatalogPage<SearchAudiobook>;
};

/** Saved library wrapper preserving `added_at` when Spotify returns it (CL-8, D5, D40). */
export type SavedItem<T> = {
  /** ISO-8601 timestamp when the item was saved (omitted on audiobooks). */
  readonly added_at?: string;
  /** Normalized saved catalog entity. */
  readonly item: T;
};

/** Raw cursor pagination inputs for `artist following` prior to validation. */
export type RawFollowingPagination = {
  /** Optional `--limit` flag value. */
  readonly limit?: string;
  /** Optional `--after` artist ID cursor. */
  readonly after?: string;
};

/** Validated cursor pagination options for `GET /me/following?type=artist` (CL-8, D44). */
export type FollowingPagination = {
  /** Validated page size (`1..50`). */
  readonly limit?: number;
  /** Optional artist ID cursor for the next page. */
  readonly after?: string;
};

/** Cursor-paginated list of followed artists returned by `GET /me/following?type=artist` (CL-8, D5, D41). */
export type FollowedArtistsPage = {
  /** Followed artists on the current page. */
  readonly items: readonly CatalogArtist[];
  /** Total followed artists reported by Spotify. */
  readonly total: number;
  /** Page size reported by Spotify. */
  readonly limit: number;
  /** Cursor for fetching the next page, when present. */
  readonly after?: string;
};

/** Validated single input token for a library or follow mutation (D7, D43). */
export type ValidatedLibraryInput =
  | { readonly kind: "id"; readonly id: string; readonly uri: string }
  | { readonly kind: "query"; readonly query: string };

/** Resolved catalog item ready for deduplication and `/me/library` mutation (D43). */
export type ResolvedLibraryItem = {
  /** Spotify entity type. */
  readonly type: CatalogEntityType;
  /** Spotify entity ID. */
  readonly id: string;
  /** Canonical Spotify URI. */
  readonly uri: string;
  /** Optional metadata summary already resolved via search-then-act. */
  readonly summary?: ItemSummary;
};

/** Result status emitted by library and follow mutations (D43). */
export type LibraryMutationStatus = "saved" | "removed" | "followed" | "unfollowed";

/** Normalized output payload for `save`, `remove`, `follow`, and `unfollow` mutations (CL-9, D12, D43, I1, I8). */
export type LibraryMutationResult = {
  /** Action status (`saved`, `removed`, `followed`, or `unfollowed`). */
  readonly status: LibraryMutationStatus;
  /** Canonical Spotify URIs mutated in deduplicated order. */
  readonly uris: readonly string[];
  /** Spotify entity IDs mutated in matching order. */
  readonly ids: readonly string[];
  /** Optional best-effort enriched metadata summaries (D12, I8). */
  readonly items?: readonly ItemSummary[];
  /** Search-then-act traces when any input was resolved from a query (D10, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Maximum limit supported by `GET /recommendations` (D44). */
export const RECOMMENDATIONS_MAX_LIMIT = 100;

/** Normalized current user profile returned by `GET /me` (CL-10, D5, D41). */
export type UserProfile = {
  /** Spotify user ID. */
  readonly id: string;
  /** Canonical Spotify user URI. */
  readonly uri: string;
  /** User display name (falling back to user ID when unset). */
  readonly display_name: string;
  /** User email address, when scope grants it. */
  readonly email?: string;
  /** ISO country code, when provided. */
  readonly country?: string;
  /** Subscription tier (`premium`, `free`, etc.), when provided. */
  readonly product?: string;
  /** Follower count. */
  readonly followers: number;
};

/** Supported entity types for `user top` (CL-10, D41, D44). */
export type TopType = "artists" | "tracks";

/** Canonical Spotify time-range parameter for `GET /me/top/{type}` (D44). */
export type TopTimeRange = "short_term" | "medium_term" | "long_term";

/** Raw CLI/harness inputs for `user top` prior to validation. */
export type RawTopInput = {
  /** Required top type (`artists` or `tracks`). */
  readonly type?: string;
  /** Optional `--time-range` (`short|medium|long|short_term|medium_term|long_term`). */
  readonly timeRange?: string;
  /** Optional `--limit` flag value. */
  readonly limit?: string;
  /** Optional `--offset` flag value. */
  readonly offset?: string;
};

/** Validated parameters for `GET /me/top/{type}` (CL-10, D44). */
export type TopInput = {
  /** Top entity type (`artists` or `tracks`). */
  readonly type: TopType;
  /** Normalized Spotify `*_term` time range, when provided. */
  readonly timeRange?: TopTimeRange;
  /** Optional validated page size (`1..50`). */
  readonly limit?: number;
  /** Optional validated offset (`>= 0`). */
  readonly offset?: number;
};

/** Paginated top tracks or top artists returned by `GET /me/top/{type}` (CL-10, D5). */
export type TopItemsPage =
  | {
      /** Top tracks list. */
      readonly type: "tracks";
      /** Tracks on the current page. */
      readonly items: readonly CatalogTrack[];
      /** Total top tracks reported by Spotify. */
      readonly total: number;
      /** Page size reported by Spotify. */
      readonly limit: number;
      /** Offset reported by Spotify. */
      readonly offset: number;
    }
  | {
      /** Top artists list. */
      readonly type: "artists";
      /** Artists on the current page. */
      readonly items: readonly CatalogArtist[];
      /** Total top artists reported by Spotify. */
      readonly total: number;
      /** Page size reported by Spotify. */
      readonly limit: number;
      /** Offset reported by Spotify. */
      readonly offset: number;
    };

/** Deprecated per-track audio analysis metrics returned by `GET /audio-features/{id}` (CL-11, D3, D45). */
export type AudioFeatures = {
  /** Spotify track ID. */
  readonly id: string;
  /** Canonical Spotify track URI. */
  readonly uri: string;
  /** Danceability score (`0.0..1.0`). */
  readonly danceability: number;
  /** Energy score (`0.0..1.0`). */
  readonly energy: number;
  /** Musical positiveness (`0.0..1.0`). */
  readonly valence: number;
  /** Estimated tempo in BPM. */
  readonly tempo: number;
  /** Overall loudness in decibels (dB). */
  readonly loudness: number;
  /** Pitch class key (`-1..11`). */
  readonly key: number;
  /** Modality (`0` minor, `1` major). */
  readonly mode: number;
  /** Acousticness confidence (`0.0..1.0`). */
  readonly acousticness: number;
  /** Instrumentalness prediction (`0.0..1.0`). */
  readonly instrumentalness: number;
  /** Presence of live audience (`0.0..1.0`). */
  readonly liveness: number;
  /** Presence of spoken words (`0.0..1.0`). */
  readonly speechiness: number;
  /** Duration in milliseconds. */
  readonly duration_ms: number;
  /** Estimated time signature (beats per bar). */
  readonly time_signature: number;
  /** Search-then-act trace when resolved from a query (D10, D42, I8). */
  readonly searched?: readonly ResolvedMatch[];
};

/** Raw CLI/harness inputs for `track recommendations` prior to validation. */
export type RawRecommendationsInput = {
  /** Optional comma-separated `--seed-tracks`. */
  readonly seedTracks?: string;
  /** Optional comma-separated `--seed-artists`. */
  readonly seedArtists?: string;
  /** Optional comma-separated `--seed-genres`. */
  readonly seedGenres?: string;
  /** Optional `--limit` (`1..100`). */
  readonly limit?: string;
};

/** Validated query parameters for `GET /recommendations` (CL-11, D3, D44). */
export type RecommendationsInput = {
  /** Seed track IDs, when provided. */
  readonly seedTracks?: readonly string[];
  /** Seed artist IDs, when provided. */
  readonly seedArtists?: readonly string[];
  /** Seed genre names, when provided. */
  readonly seedGenres?: readonly string[];
  /** Optional validated limit (`1..100`). */
  readonly limit?: number;
};

/** Deprecated seed-based track recommendations returned by `GET /recommendations` (CL-11, D3, D45). */
export type Recommendations = {
  /** Recommended tracks. */
  readonly tracks: readonly CatalogTrack[];
};
