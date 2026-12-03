import { z } from "zod";
import { spotifyFetch as defaultFetch, type FetchFn } from "../../api/client.js";
import { ErrorCode, ExitCode, SpotifyCliError } from "../../errors.js";
import {
  PLAYLIST_ADDITIONAL_TYPES,
  type PlaylistError,
  type PlaylistItemType,
  type PlaylistSnapshotResponse,
} from "../../playlists/nouns.ts";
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
import type { ItemSummary } from "../../shared/entity.ts";
import { err, ok, type Result } from "../../shared/types.ts";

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

const TrackSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({ name: z.string() }),
});

const EpisodeSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
});

const PlaylistSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.object({ display_name: z.string().nullable().optional(), id: z.string().optional() }).optional(),
});

const SearchEnvelopeRaw = z.object({
  tracks: z.object({ items: z.array(z.unknown()) }).optional(),
  episodes: z.object({ items: z.array(z.unknown()) }).optional(),
  playlists: z.object({ items: z.array(z.unknown()) }).optional(),
});

function parseItemSummary(type: PlaylistItemType, raw: unknown): ItemSummary | undefined {
  switch (type) {
    case "track": {
      const p = TrackSummaryRaw.safeParse(raw);
      if (!p.success) return undefined;
      return {
        type: "track",
        id: p.data.id,
        name: p.data.name,
        artist: p.data.artists.map((a) => a.name).join(", "),
        album: p.data.album.name,
      };
    }
    case "episode": {
      const p = EpisodeSummaryRaw.safeParse(raw);
      if (!p.success) return undefined;
      return { type: "episode", id: p.data.id, name: p.data.name, show: p.data.show?.name ?? "unknown" };
    }
    default:
      return type satisfies never;
  }
}

function mapError(error: unknown): PlaylistError {
  if (error instanceof SpotifyCliError) {
    if (error.exitCode === ExitCode.AUTH) {
      throw error;
    }
    if (error.exitCode === ExitCode.NETWORK) {
      return { exitCode: 4, code: "NETWORK_ERROR", message: error.message };
    }
    if (error.details.code === ErrorCode.NOT_FOUND) {
      return { exitCode: 3, code: "NOT_FOUND", message: error.message };
    }
    if (error.details.code === ErrorCode.FORBIDDEN) {
      return { exitCode: 3, code: "FORBIDDEN", message: error.message };
    }
    if (error.details.code === ErrorCode.RATE_LIMITED) {
      return { exitCode: 3, code: "RATE_LIMITED", message: error.message };
    }
    return { exitCode: 3, code: "API_ERROR", message: error.message };
  }
  return { exitCode: 3, code: "API_ERROR", message: error instanceof Error ? error.message : String(error) };
}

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
  const getPlaylist: GetPlaylist = async (id) => {
    try {
      const data = await fetch(`/playlists/${id}`, {
        params: { additional_types: PLAYLIST_ADDITIONAL_TYPES },
      });
      return ok(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listUserPlaylists: ListUserPlaylists = async (pagination) => {
    try {
      const params: Record<string, number> = {};
      if (pagination.limit !== undefined) params.limit = pagination.limit;
      if (pagination.offset !== undefined) params.offset = pagination.offset;
      const data = await fetch("/me/playlists", Object.keys(params).length > 0 ? { params } : undefined);
      return ok(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listPlaylistItems: ListPlaylistItems = async (id, pagination) => {
    try {
      const params: Record<string, string | number> = { additional_types: PLAYLIST_ADDITIONAL_TYPES };
      if (pagination.limit !== undefined) params.limit = pagination.limit;
      if (pagination.offset !== undefined) params.offset = pagination.offset;
      const data = await fetch(`/playlists/${id}/items`, { params });
      return ok(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const invalidSearchError: PlaylistError = {
    exitCode: 3,
    code: "API_ERROR",
    message: "Invalid search response from Spotify",
  };

  const searchTopPlaylist: SearchTopPlaylist = async (query) => {
    try {
      const raw = await fetch("/search", { params: { q: query, type: "playlist", limit: 10 } });
      const parsed = SearchEnvelopeRaw.safeParse(raw);
      if (!parsed.success || parsed.data.playlists === undefined) return err(invalidSearchError);
      const first = parsed.data.playlists.items.find((entry) => entry !== null && entry !== undefined);
      if (first === undefined) return ok(undefined);
      const summary = PlaylistSummaryRaw.safeParse(first);
      if (!summary.success) return err(invalidSearchError);
      return ok({
        type: "playlist",
        id: summary.data.id,
        name: summary.data.name,
        owner: summary.data.owner?.display_name ?? summary.data.owner?.id ?? "unknown",
      });
    } catch (error) {
      return err(mapError(error));
    }
  };

  const createPlaylist: CreatePlaylist = async (request) => {
    try {
      const body: Record<string, unknown> = { name: request.name };
      if (request.description !== undefined) body.description = request.description;
      if (request.public !== undefined) body.public = request.public;
      if (request.collaborative !== undefined) body.collaborative = request.collaborative;
      const data = await fetch("/me/playlists", { method: "POST", body });
      return ok(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const updatePlaylist: UpdatePlaylist = async (request) => {
    try {
      const body: Record<string, unknown> = {};
      if (request.name !== undefined) body.name = request.name;
      if (request.description !== undefined) body.description = request.description;
      if (request.public !== undefined) body.public = request.public;
      if (request.collaborative !== undefined) body.collaborative = request.collaborative;
      await fetch(`/playlists/${request.id}`, { method: "PUT", body });
      return ok(undefined);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const addPlaylistItems: AddPlaylistItems = async (id, uris, position) => {
    try {
      const body: Record<string, unknown> = { uris };
      if (position !== undefined) body.position = position;
      const data = await fetch(`/playlists/${id}/items`, { method: "POST", body });
      return parseSnapshotResponse(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const replacePlaylistItems: ReplacePlaylistItems = async (id, uris) => {
    try {
      const data = await fetch(`/playlists/${id}/items`, { method: "PUT", body: { uris } });
      return parseSnapshotResponse(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const removePlaylistItems: RemovePlaylistItems = async (id, uris) => {
    try {
      const data = await fetch(`/playlists/${id}/items`, {
        method: "DELETE",
        body: { items: uris.map((uri) => ({ uri })) },
      });
      return parseSnapshotResponse(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const searchTopPlaylistItem: SearchTopPlaylistItem = async (query, type) => {
    try {
      // Fetch 10 slots so leading null search entries do not hide valid matches (I2)
      const raw = await fetch("/search", { params: { q: query, type, limit: 10 } });
      const parsed = SearchEnvelopeRaw.safeParse(raw);
      if (!parsed.success) return err(invalidSearchError);
      const bucket = type === "track" ? parsed.data.tracks : parsed.data.episodes;
      if (bucket === undefined) return err(invalidSearchError);
      const first = bucket.items.find((entry) => entry !== null && entry !== undefined);
      if (first === undefined) return ok(undefined);
      const summary = parseItemSummary(type, first);
      if (summary === undefined) return err(invalidSearchError);
      return ok(summary);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const lookupPlaylistItemSummary: LookupPlaylistItemSummary = async (type, id) => {
    try {
      const path = type === "track" ? `/tracks/${id}` : `/episodes/${id}`;
      const raw = await fetch(path);
      return ok(parseItemSummary(type, raw));
    } catch (error) {
      return err(mapError(error));
    }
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
