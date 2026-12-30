/**
 * Playlist mock port implementations for `src/integrations/spotify-api/mock.ts`.
 *
 * @internal
 * @module
 */

import { PLAYLIST_ADDITIONAL_TYPES, PLAYLIST_MAX_URIS_PER_REQUEST } from "../../playlists/nouns.ts";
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
import { err, ok } from "../../shared/types.ts";
import { FIXTURE_CATALOG, FIXTURE_EPISODE_1, FIXTURE_TRACK_1, FIXTURE_TRACK_2 } from "./mock-fixtures.ts";
import { buildPaginationParams, type MockState, nextHttpApiError } from "./mock-state.ts";

/** @internal */
export function createPlaylistMockPorts(state: MockState): {
  readonly getPlaylist: GetPlaylist;
  readonly listUserPlaylists: ListUserPlaylists;
  readonly listPlaylistItems: ListPlaylistItems;
  readonly searchTopPlaylist: SearchTopPlaylist;
  readonly createPlaylist: CreatePlaylist;
  readonly updatePlaylist: UpdatePlaylist;
  readonly addPlaylistItems: AddPlaylistItems;
  readonly replacePlaylistItems: ReplacePlaylistItems;
  readonly removePlaylistItems: RemovePlaylistItems;
  readonly searchTopPlaylistItem: SearchTopPlaylistItem;
  readonly lookupPlaylistItemSummary: LookupPlaylistItemSummary;
} {
  const getPlaylist: GetPlaylist = async (id) => {
    state.calls += 1;
    const basePath = `/playlists/${id}`;
    state.recordedLastQuery = `GET ${basePath}?additional_types=${PLAYLIST_ADDITIONAL_TYPES}`;
    const queuedErr = nextHttpApiError(state, basePath);
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.playlistMode === "malformed") return ok({ broken: true });
    return ok({
      id,
      uri: `spotify:playlist:${id}`,
      name: "Today's Top Hits",
      description: "Top hits right now",
      owner: { id: "spotify", display_name: "Spotify" },
      public: true,
      collaborative: false,
      followers: { total: 1200000 },
      items: { total: state.playlistMode === "empty" ? 0 : state.playlistMode === "mixed" ? 4 : 2 },
      snapshot_id: "snap_pl_1",
    });
  };

  const listUserPlaylists: ListUserPlaylists = async (pagination) => {
    state.calls += 1;
    const qs = buildPaginationParams(pagination);
    state.recordedLastQuery = `GET /me/playlists${qs}`;
    const queuedErr = nextHttpApiError(state, "/me/playlists");
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.playlistsListMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    if (state.playlistsListMode === "empty") {
      return ok({ items: [], total: 0, limit, offset });
    }
    const all = [
      {
        id: "37i9dQZF1DXcBWIGoYBM5M",
        uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
        name: "Today's Top Hits",
        description: "Top hits right now",
        owner: { id: "spotify", display_name: "Spotify" },
        public: true,
        collaborative: false,
        items: { total: 2 },
        snapshot_id: "snap_pl_1",
      },
      {
        id: "2xK9mN4pQ8rS1tV5wX7yZ0",
        uri: "spotify:playlist:2xK9mN4pQ8rS1tV5wX7yZ0",
        name: "Weekend Mix",
        description: "",
        owner: { id: "alice", display_name: "Alice" },
        public: false,
        collaborative: true,
        items: { total: 12 },
        snapshot_id: "snap_pl_2",
      },
    ];
    return ok({ items: all.slice(offset, offset + limit), total: all.length, limit, offset });
  };

  const listPlaylistItems: ListPlaylistItems = async (id, pagination) => {
    state.calls += 1;
    const basePath = `/playlists/${id}/items`;
    const extraParts = [`additional_types=${PLAYLIST_ADDITIONAL_TYPES}`];
    if (pagination.limit !== undefined) extraParts.push(`limit=${pagination.limit}`);
    if (pagination.offset !== undefined) extraParts.push(`offset=${pagination.offset}`);
    state.recordedLastQuery = `GET ${basePath}?${extraParts.join("&")}`;
    const queuedErr = nextHttpApiError(state, `/playlists/${id}`);
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.playlistMode === "malformed") return ok({ broken: true });
    const limit = pagination.limit ?? 100;
    const offset = pagination.offset ?? 0;
    if (state.playlistMode === "empty") {
      return ok({ items: [], total: 0, limit, offset });
    }
    const all =
      state.playlistMode === "mixed"
        ? [
            { added_at: "2026-03-14T18:03:21Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_TRACK_1 },
            { added_at: "2026-03-15T10:00:00Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_EPISODE_1 },
            { added_at: "2026-03-10T09:00:00Z", added_by: { id: "alice" }, is_local: false, item: null },
            {
              added_at: "2026-03-11T12:00:00Z",
              added_by: { id: "alice" },
              is_local: true,
              item: {
                type: "track",
                id: null,
                uri: "spotify:local:Local+Band:Demos:Demo+Recording:180",
                name: "Demo Recording",
                artists: [{ name: "Local Band" }],
                album: { name: "Demos" },
                duration_ms: 180000,
              },
            },
          ]
        : [
            { added_at: "2026-03-14T18:03:21Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_TRACK_1 },
            { added_at: "2026-03-14T18:05:00Z", added_by: { id: "alice" }, is_local: false, item: FIXTURE_TRACK_2 },
          ];
    return ok({ items: all.slice(offset, offset + limit), total: all.length, limit, offset });
  };

  const searchTopPlaylist: SearchTopPlaylist = async (_query) => {
    state.calls += 1;
    if (state.nextSearchEmpty) {
      state.nextSearchEmpty = false;
      return ok(undefined);
    }
    const playlist = FIXTURE_CATALOG.playlist;
    return ok(playlist.type === "playlist" ? playlist : undefined);
  };

  const createPlaylist: CreatePlaylist = async (req) => {
    state.calls += 1;
    const body: Record<string, unknown> = { name: req.name };
    if (req.description !== undefined) body.description = req.description;
    if (req.public !== undefined) body.public = req.public;
    if (req.collaborative !== undefined) body.collaborative = req.collaborative;
    state.recordedLastQuery = `POST /me/playlists ${JSON.stringify(body)}`;
    const queuedErr = nextHttpApiError(state, "/me/playlists");
    if (queuedErr !== undefined) return err(queuedErr);
    if (state.playlistMode === "malformed") return ok({ broken: true });
    return ok({
      id: "pl_created_1",
      uri: "spotify:playlist:pl_created_1",
      name: req.name,
      description: req.description ?? "",
      owner: { id: "alice", display_name: "Alice" },
      public: req.public ?? true,
      collaborative: req.collaborative ?? false,
      followers: { total: 0 },
      items: { total: 0 },
      snapshot_id: "snap_created_1",
    });
  };

  const updatePlaylist: UpdatePlaylist = async (req) => {
    state.calls += 1;
    const path = `/playlists/${req.id}`;
    const body: Record<string, unknown> = {};
    if (req.name !== undefined) body.name = req.name;
    if (req.description !== undefined) body.description = req.description;
    if (req.public !== undefined) body.public = req.public;
    if (req.collaborative !== undefined) body.collaborative = req.collaborative;
    state.recordedLastQuery = `PUT ${path} ${JSON.stringify(body)}`;
    const queuedErr = nextHttpApiError(state, path);
    return queuedErr !== undefined ? err(queuedErr) : ok(undefined);
  };

  const addPlaylistItems: AddPlaylistItems = async (id, uris, position) => {
    if (uris.length > PLAYLIST_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: POST /playlists/${id}/items received ${uris.length} URIs (max 100)`);
    }
    state.calls += 1;
    const path = `/playlists/${id}/items`;
    const posPart = position !== undefined ? `, position=${position}` : "";
    const entry = `POST ${path} (${uris.length} uris${posPart})`;
    state.recordedLastQuery = entry;
    state.recordedQueries.push(entry);
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    state.addSeq += 1;
    return ok({ snapshot_id: `snap_add_${state.addSeq}` });
  };

  const replacePlaylistItems: ReplacePlaylistItems = async (id, uris) => {
    if (uris.length > PLAYLIST_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: PUT /playlists/${id}/items received ${uris.length} URIs (max 100)`);
    }
    state.calls += 1;
    const path = `/playlists/${id}/items`;
    const entry = `PUT ${path} (${uris.length} uris)`;
    state.recordedLastQuery = entry;
    state.recordedQueries.push(entry);
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    state.replaceSeq += 1;
    return ok({ snapshot_id: `snap_replace_${state.replaceSeq}` });
  };

  const removePlaylistItems: RemovePlaylistItems = async (id, uris) => {
    if (uris.length > PLAYLIST_MAX_URIS_PER_REQUEST) {
      throw new Error(`Contract mismatch: DELETE /playlists/${id}/items received ${uris.length} URIs (max 100)`);
    }
    state.calls += 1;
    const path = `/playlists/${id}/items`;
    const entry = `DELETE ${path} (${uris.length} uris)`;
    state.recordedLastQuery = entry;
    state.recordedQueries.push(entry);
    const queuedErr = nextHttpApiError(state, path);
    if (queuedErr !== undefined) return err(queuedErr);
    state.removeSeq += 1;
    return ok({ snapshot_id: `snap_remove_${state.removeSeq}` });
  };

  const searchTopPlaylistItem: SearchTopPlaylistItem = async (_query, type) => {
    state.calls += 1;
    if (state.nextSearchEmpty) {
      state.nextSearchEmpty = false;
      return ok(undefined);
    }
    return ok(FIXTURE_CATALOG[type]);
  };

  const lookupPlaylistItemSummary: LookupPlaylistItemSummary = async (type, id) => {
    state.calls += 1;
    if (state.nextLookupFail) {
      state.nextLookupFail = false;
      return err({ exitCode: 3, code: "API_ERROR", message: "Metadata lookup failed" });
    }
    const candidate = FIXTURE_CATALOG[type];
    return ok(candidate.id === id ? candidate : undefined);
  };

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
