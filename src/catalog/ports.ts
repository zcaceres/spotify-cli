import type { ItemSummary } from "../shared/entity.ts";
import type { Result } from "../shared/types.ts";
import type {
  ArtistAlbumGroup,
  CatalogEntityType,
  CatalogError,
  CatalogPagination,
  FollowingPagination,
  RecommendationsInput,
  SearchInput,
  TopInput,
} from "./nouns.ts";

/** Execute `GET /search` returning raw Spotify JSON for domain Zod parsing. */
export type SearchCatalog = (input: SearchInput) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /tracks/{id}`. */
export type GetTrack = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /albums/{id}`. */
export type GetAlbum = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /albums/{id}/tracks`. */
export type ListAlbumTracks = (id: string, pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /artists/{id}`. */
export type GetArtist = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Options for listing an artist's albums via `GET /artists/{id}/albums`. */
export type ListArtistAlbumsOptions = CatalogPagination & {
  /** Optional release group filter (`album,single,appears_on,compilation`). */
  readonly includeGroups?: readonly ArtistAlbumGroup[];
};

/** Fetch raw Spotify JSON for `GET /artists/{id}/albums`. */
export type ListArtistAlbums = (id: string, options: ListArtistAlbumsOptions) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /shows/{id}`. */
export type GetShow = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /shows/{id}/episodes`. */
export type ListShowEpisodes = (id: string, pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /episodes/{id}`. */
export type GetEpisode = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /audiobooks/{id}`. */
export type GetAudiobook = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /audiobooks/{id}/chapters`. */
export type ListAudiobookChapters = (
  id: string,
  pagination: CatalogPagination,
) => Promise<Result<unknown, CatalogError>>;

/** Search Spotify for the top non-null catalog item matching a query and type (D10). */
export type SearchTopCatalogItem = (
  query: string,
  type: CatalogEntityType,
) => Promise<Result<ItemSummary | undefined, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/tracks`. */
export type ListSavedTracks = (pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/albums`. */
export type ListSavedAlbums = (pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/shows`. */
export type ListSavedShows = (pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/episodes`. */
export type ListSavedEpisodes = (pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/audiobooks`. */
export type ListSavedAudiobooks = (pagination: CatalogPagination) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/following?type=artist`. */
export type ListFollowedArtists = (pagination: FollowingPagination) => Promise<Result<unknown, CatalogError>>;

/** Save or follow up to 40 Spotify URIs via `PUT /me/library?uris=...` (D43, I5). */
export type SaveLibraryItems = (uris: readonly string[]) => Promise<Result<void, CatalogError>>;

/** Remove or unfollow up to 40 Spotify URIs via `DELETE /me/library?uris=...` (D43, I5). */
export type RemoveLibraryItems = (uris: readonly string[]) => Promise<Result<void, CatalogError>>;

/** Fetch a single catalog {@link ItemSummary} for best-effort mutation enrichment (D12, I8). */
export type LookupCatalogItemSummary = (
  type: CatalogEntityType,
  id: string,
) => Promise<Result<ItemSummary | undefined, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me`. */
export type GetCurrentUser = () => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /me/top/{type}`. */
export type GetTopItems = (input: TopInput) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /audio-features/{id}` (translating `403`/`404` to `DEPRECATED`, D3). */
export type GetAudioFeatures = (id: string) => Promise<Result<unknown, CatalogError>>;

/** Fetch raw Spotify JSON for `GET /recommendations` (translating `403`/`404` to `DEPRECATED`, D3). */
export type GetRecommendations = (input: RecommendationsInput) => Promise<Result<unknown, CatalogError>>;
