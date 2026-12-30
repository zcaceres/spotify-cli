import { z } from "zod";
import { spotifyFetch as defaultFetch, type FetchFn } from "../../api/client.js";
import { PLAYLIST_ADDITIONAL_TYPES, type PlaylistError, type PlaylistSnapshotResponse } from "../../playlists/nouns.ts";
import type {
  AddPlaylistItems,
  CreatePlaylist,
  GetPlaylist,
  ListPlaylistItems,
  ListUserPlaylists,
  LookupPlaylistItemSummary,
  RemovePlaylistItems,
  ReplacePlaylistItems,
  SearchTopPlaylist,
  SearchTopPlaylistItem,
  UpdatePlaylist,
} from "../../playlists/ports.ts";
import { err, ok, type Result } from "../../shared/types.ts";
import { runApiPort, runApiPortResult } from "./error-map.ts";
import { ENTITY_PLURAL_PATH, extractTopSearchSummary, parseItemSummary } from "./item-summary.ts";

/** Real Spotify Web API adapter implementing all `src/playlists/` ports over a {@link FetchFn}. */
export type RealSpotifyPlaylists = {
  /** `GET /playlists/{id}?additional_types=track,episode` */
  readonly getPlaylist: GetPlaylist;
  /** `GET /me/playlists` */
  readonly listUserPlaylists: ListUserPlaylists;
  /** `GET /playlists/{id}/items?additional_types=track,episode` */
  readonly listPlaylistItems: ListPlaylistItems;
  /** `GET /search?type=playlist&limit=10` */
  readonly searchTopPlaylist: SearchTopPlaylist;
  /** `POST /me/playlists` */
  readonly createPlaylist: CreatePlaylist;
  /** `PUT /playlists/{id}` */
  readonly updatePlaylist: UpdatePlaylist;
  /** `POST /playlists/{id}/items` */
  readonly addPlaylistItems: AddPlaylistItems;
  /** `PUT /playlists/{id}/items` */
  readonly replacePlaylistItems: ReplacePlaylistItems;
  /** `DELETE /playlists/{id}/items` */
  readonly removePlaylistItems: RemovePlaylistItems;
  /** `GET /search?type=track|episode&limit=10` */
  readonly searchTopPlaylistItem: SearchTopPlaylistItem;
  /** Single-item metadata lookup for best-effort enrichment. */
  readonly lookupPlaylistItemSummary: LookupPlaylistItemSummary;
};

const SnapshotRawSchema = z.object({
  snapshot_id: z.string(),
});

function parseSnapshotResponse(raw: unknown): Result<PlaylistSnapshotResponse, PlaylistError> {
  const parsed = SnapshotRawSchema.safeParse(raw);
  if (!parsed.success) {
    return err({ exitCode: 3, code: "API_ERROR", message: "Invalid playlist mutation response from Spotify" });
  }
  return ok({ snapshot_id: parsed.data.snapshot_id });
}

/**
 * Create a {@link RealSpotifyPlaylists} adapter backed by a Spotify Web API {@link FetchFn}.
 *
 * @param fetch - Authenticated fetch function (defaults to {@link defaultFetch}).
 * @returns Real Spotify playlists port implementations.
 */
export function createRealSpotifyPlaylists(fetch: FetchFn = defaultFetch): RealSpotifyPlaylists {
  const getPlaylist: GetPlaylist = (id) =>
    runApiPort(() =>
      fetch(`/playlists/${id}`, {
        params: { additional_types: PLAYLIST_ADDITIONAL_TYPES },
      }),
    );

  const listUserPlaylists: ListUserPlaylists = (pagination) =>
    runApiPort(() => {
      const params: Record<string, number> = {};
      if (pagination.limit !== undefined) params.limit = pagination.limit;
      if (pagination.offset !== undefined) params.offset = pagination.offset;
      return fetch("/me/playlists", Object.keys(params).length > 0 ? { params } : undefined);
    });

  const listPlaylistItems: ListPlaylistItems = (id, pagination) =>
    runApiPort(() => {
      const params: Record<string, string | number> = { additional_types: PLAYLIST_ADDITIONAL_TYPES };
      if (pagination.limit !== undefined) params.limit = pagination.limit;
      if (pagination.offset !== undefined) params.offset = pagination.offset;
      return fetch(`/playlists/${id}/items`, { params });
    });

  const searchTopPlaylist: SearchTopPlaylist = (query) =>
    runApiPortResult(async () => {
      const raw = await fetch("/search", { params: { q: query, type: "playlist", limit: 10 } });
      return extractTopSearchSummary("playlist", raw);
    });

  const createPlaylist: CreatePlaylist = (request) =>
    runApiPort(() => {
      const body: Record<string, unknown> = { name: request.name };
      if (request.description !== undefined) body.description = request.description;
      if (request.public !== undefined) body.public = request.public;
      if (request.collaborative !== undefined) body.collaborative = request.collaborative;
      return fetch("/me/playlists", { method: "POST", body });
    });

  const updatePlaylist: UpdatePlaylist = (request) =>
    runApiPort(async () => {
      const body: Record<string, unknown> = {};
      if (request.name !== undefined) body.name = request.name;
      if (request.description !== undefined) body.description = request.description;
      if (request.public !== undefined) body.public = request.public;
      if (request.collaborative !== undefined) body.collaborative = request.collaborative;
      await fetch(`/playlists/${request.id}`, { method: "PUT", body });
    });

  const addPlaylistItems: AddPlaylistItems = (id, uris, position) =>
    runApiPortResult(async () => {
      const body: Record<string, unknown> = { uris };
      if (position !== undefined) body.position = position;
      const data = await fetch(`/playlists/${id}/items`, { method: "POST", body });
      return parseSnapshotResponse(data);
    });

  const replacePlaylistItems: ReplacePlaylistItems = (id, uris) =>
    runApiPortResult(async () => {
      const data = await fetch(`/playlists/${id}/items`, { method: "PUT", body: { uris } });
      return parseSnapshotResponse(data);
    });

  const removePlaylistItems: RemovePlaylistItems = (id, uris) =>
    runApiPortResult(async () => {
      const data = await fetch(`/playlists/${id}/items`, {
        method: "DELETE",
        body: { items: uris.map((uri) => ({ uri })) },
      });
      return parseSnapshotResponse(data);
    });

  const searchTopPlaylistItem: SearchTopPlaylistItem = (query, type) =>
    runApiPortResult(async () => {
      // Fetch 10 slots so leading null search entries do not hide valid matches (I2)
      const raw = await fetch("/search", { params: { q: query, type, limit: 10 } });
      return extractTopSearchSummary(type, raw);
    });

  const lookupPlaylistItemSummary: LookupPlaylistItemSummary = (type, id) =>
    runApiPort(async () => {
      const raw = await fetch(`/${ENTITY_PLURAL_PATH[type]}/${encodeURIComponent(id)}`);
      return parseItemSummary(type, raw);
    });

  return {
    getPlaylist,
    listUserPlaylists,
    listPlaylistItems,
    searchTopPlaylist,
    createPlaylist,
    updatePlaylist,
    addPlaylistItems,
    replacePlaylistItems,
    removePlaylistItems,
    searchTopPlaylistItem,
    lookupPlaylistItemSummary,
  };
}
