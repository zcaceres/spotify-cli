import type { ItemSummary } from "../shared/entity.ts";
import type { Result } from "../shared/types.ts";
import type { ArtistAlbumGroup, CatalogEntityType, CatalogError, CatalogPagination, SearchInput } from "./nouns.ts";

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

/** Search Spotify for the top non-null catalog item matching a query and type (D42). */
export type SearchTopCatalogItem = (
  query: string,
  type: CatalogEntityType,
) => Promise<Result<ItemSummary | undefined, CatalogError>>;
