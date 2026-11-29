import type { ItemSummary } from "../shared/entity.ts";
import type { Result } from "../shared/types.ts";
import type { CreatePlaylistRequest, PlaylistError, PlaylistPagination, UpdatePlaylistRequest } from "./nouns.ts";

/** Port fetching `GET /playlists/{id}?additional_types=track,episode` (D33). */
export type GetPlaylist = (id: string) => Promise<Result<unknown, PlaylistError>>;

/** Port fetching `GET /me/playlists` with optional pagination (D38). */
export type ListUserPlaylists = (pagination: PlaylistPagination) => Promise<Result<unknown, PlaylistError>>;

/** Port fetching `GET /playlists/{id}/items?additional_types=track,episode` with optional pagination (D6, D33, D38). */
export type ListPlaylistItems = (id: string, pagination: PlaylistPagination) => Promise<Result<unknown, PlaylistError>>;

/** Port searching Spotify catalog for the top matching playlist (D10, D34). */
export type SearchTopPlaylist = (
  query: string,
) => Promise<Result<Extract<ItemSummary, { readonly type: "playlist" }> | undefined, PlaylistError>>;

/** Port creating a playlist via `POST /me/playlists` (D37). */
export type CreatePlaylist = (request: CreatePlaylistRequest) => Promise<Result<unknown, PlaylistError>>;

/** Port updating playlist metadata via `PUT /playlists/{id}` (D34, D37). */
export type UpdatePlaylist = (request: UpdatePlaylistRequest) => Promise<Result<void, PlaylistError>>;
