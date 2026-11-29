import type { ItemSummary } from "../shared/entity.ts";
import type { Result } from "../shared/types.ts";
import type {
  CreatePlaylistRequest,
  PlaylistError,
  PlaylistItemType,
  PlaylistPagination,
  PlaylistSnapshotResponse,
  UpdatePlaylistRequest,
} from "./nouns.ts";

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

/** Port adding a chunk of up to 100 URIs via `POST /playlists/{id}/items` (D9, D36, I5). */
export type AddPlaylistItems = (
  id: string,
  uris: readonly string[],
  position?: number,
) => Promise<Result<PlaylistSnapshotResponse, PlaylistError>>;

/** Port replacing playlist items (0..100 URIs) via `PUT /playlists/{id}/items` (D3, D35, I5). */
export type ReplacePlaylistItems = (
  id: string,
  uris: readonly string[],
) => Promise<Result<PlaylistSnapshotResponse, PlaylistError>>;

/** Port removing a chunk of up to 100 URIs via `DELETE /playlists/{id}/items` (D9, D36, I5). */
export type RemovePlaylistItems = (
  id: string,
  uris: readonly string[],
) => Promise<Result<PlaylistSnapshotResponse, PlaylistError>>;

/** Port searching Spotify catalog for the top matching track or episode (D10, D33). */
export type SearchTopPlaylistItem = (
  query: string,
  type: PlaylistItemType,
) => Promise<Result<ItemSummary | undefined, PlaylistError>>;

/** Port performing best-effort metadata lookup for a track or episode (D12, I8). */
export type LookupPlaylistItemSummary = (
  type: PlaylistItemType,
  id: string,
) => Promise<Result<ItemSummary | undefined, PlaylistError>>;

/** Port reading a UTF-8 batch input file for `--uris-file` (D10, D38). */
export type ReadBatchFile = (path: string) => Promise<Result<string, PlaylistError>>;

/** Port reading piped stdin text for `-` batch input (D10, D38). */
export type ReadBatchStdin = () => Promise<Result<string, PlaylistError>>;
