import { z } from "zod";
import { spotifyFetch as defaultFetch, type FetchFn } from "../../api/client.js";
import type { CatalogEntityType, CatalogError } from "../../catalog/nouns.ts";
import type {
  GetAlbum,
  GetArtist,
  GetAudiobook,
  GetAudioFeatures,
  GetCurrentUser,
  GetEpisode,
  GetRecommendations,
  GetShow,
  GetTopItems,
  GetTrack,
  ListAlbumTracks,
  ListArtistAlbums,
  ListAudiobookChapters,
  ListFollowedArtists,
  ListSavedAlbums,
  ListSavedAudiobooks,
  ListSavedEpisodes,
  ListSavedShows,
  ListSavedTracks,
  ListShowEpisodes,
  LookupCatalogItemSummary,
  RemoveLibraryItems,
  SaveLibraryItems,
  SearchCatalog,
  SearchTopCatalogItem,
} from "../../catalog/ports.ts";
import { ErrorCode, ExitCode, SpotifyCliError } from "../../errors.js";
import type { ItemSummary } from "../../shared/entity.ts";
import { err, ok } from "../../shared/types.ts";

const AUDIO_FEATURES_DEPRECATED_MSG =
  "Audio Features API is restricted. Spotify removed access for most apps in November 2024. See: https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api";
const RECOMMENDATIONS_DEPRECATED_MSG =
  "Recommendations API is no longer available. Spotify removed access in November 2024. See: https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api";

/** Real Spotify Web API adapter implementing all `src/catalog/` ports over a {@link FetchFn}. */
export type RealSpotifyCatalog = {
  /** `GET /search` */
  readonly searchCatalog: SearchCatalog;
  /** `GET /tracks/{id}` */
  readonly getTrack: GetTrack;
  /** `GET /albums/{id}` */
  readonly getAlbum: GetAlbum;
  /** `GET /albums/{id}/tracks` */
  readonly listAlbumTracks: ListAlbumTracks;
  /** `GET /artists/{id}` */
  readonly getArtist: GetArtist;
  /** `GET /artists/{id}/albums` */
  readonly listArtistAlbums: ListArtistAlbums;
  /** `GET /shows/{id}` */
  readonly getShow: GetShow;
  /** `GET /shows/{id}/episodes` */
  readonly listShowEpisodes: ListShowEpisodes;
  /** `GET /episodes/{id}` */
  readonly getEpisode: GetEpisode;
  /** `GET /audiobooks/{id}` */
  readonly getAudiobook: GetAudiobook;
  /** `GET /audiobooks/{id}/chapters` */
  readonly listAudiobookChapters: ListAudiobookChapters;
  /** `GET /search?type=<entity>&limit=10` returning the top non-null {@link ItemSummary}. */
  readonly searchTopCatalogItem: SearchTopCatalogItem;
  /** `GET /me/tracks` */
  readonly listSavedTracks: ListSavedTracks;
  /** `GET /me/albums` */
  readonly listSavedAlbums: ListSavedAlbums;
  /** `GET /me/shows` */
  readonly listSavedShows: ListSavedShows;
  /** `GET /me/episodes` */
  readonly listSavedEpisodes: ListSavedEpisodes;
  /** `GET /me/audiobooks` */
  readonly listSavedAudiobooks: ListSavedAudiobooks;
  /** `GET /me/following?type=artist` */
  readonly listFollowedArtists: ListFollowedArtists;
  /** `PUT /me/library?uris=...` */
  readonly saveLibraryItems: SaveLibraryItems;
  /** `DELETE /me/library?uris=...` */
  readonly removeLibraryItems: RemoveLibraryItems;
  /** Single-item metadata lookup for best-effort enrichment. */
  readonly lookupCatalogItemSummary: LookupCatalogItemSummary;
  /** `GET /me` */
  readonly getCurrentUser: GetCurrentUser;
  /** `GET /me/top/{type}` */
  readonly getTopItems: GetTopItems;
  /** `GET /audio-features/{id}` (`403`/`404` -> `DEPRECATED`, D3). */
  readonly getAudioFeatures: GetAudioFeatures;
  /** `GET /recommendations` (`403`/`404` -> `DEPRECATED`, D3). */
  readonly getRecommendations: GetRecommendations;
};

const TrackSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({ name: z.string() }),
});

const AlbumSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
});

const ArtistSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
});

const ShowSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  publisher: z.string().optional(),
});

const EpisodeSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  show: z.object({ name: z.string() }).nullable().optional(),
});

const AudiobookSummaryRaw = z.object({
  id: z.string(),
  name: z.string(),
  authors: z.array(z.object({ name: z.string() })).optional(),
});

const SearchBucketSchema = z.object({
  items: z.array(z.unknown()),
});

const PLURAL_PATH: Readonly<Record<CatalogEntityType, string>> = {
  track: "tracks",
  album: "albums",
  artist: "artists",
  show: "shows",
  episode: "episodes",
  audiobook: "audiobooks",
};

function parseItemSummary(type: CatalogEntityType, raw: unknown): ItemSummary | undefined {
  switch (type) {
    case "track": {
      const parsed = TrackSummaryRaw.safeParse(raw);
      if (!parsed.success) return undefined;
      return {
        type: "track",
        id: parsed.data.id,
        name: parsed.data.name,
        artist: parsed.data.artists.map((artist) => artist.name).join(", "),
        album: parsed.data.album.name,
      };
    }
    case "album": {
      const parsed = AlbumSummaryRaw.safeParse(raw);
      if (!parsed.success) return undefined;
      return {
        type: "album",
        id: parsed.data.id,
        name: parsed.data.name,
        artist: parsed.data.artists.map((artist) => artist.name).join(", "),
      };
    }
    case "artist": {
      const parsed = ArtistSummaryRaw.safeParse(raw);
      if (!parsed.success) return undefined;
      return { type: "artist", id: parsed.data.id, name: parsed.data.name };
    }
    case "show": {
      const parsed = ShowSummaryRaw.safeParse(raw);
      if (!parsed.success) return undefined;
      return {
        type: "show",
        id: parsed.data.id,
        name: parsed.data.name,
        publisher: parsed.data.publisher ?? "unknown",
      };
    }
    case "episode": {
      const parsed = EpisodeSummaryRaw.safeParse(raw);
      if (!parsed.success) return undefined;
      return {
        type: "episode",
        id: parsed.data.id,
        name: parsed.data.name,
        show: parsed.data.show?.name ?? "unknown",
      };
    }
    case "audiobook": {
      const parsed = AudiobookSummaryRaw.safeParse(raw);
      if (!parsed.success) return undefined;
      return {
        type: "audiobook",
        id: parsed.data.id,
        name: parsed.data.name,
        authors: parsed.data.authors?.map((author) => author.name).join(", ") || "unknown",
      };
    }
    default:
      return type satisfies never;
  }
}

function mapError(error: unknown, deprecatedMessage?: string): CatalogError {
  if (error instanceof SpotifyCliError) {
    if (error.exitCode === ExitCode.AUTH) {
      throw error;
    }
    if (error.exitCode === ExitCode.NETWORK) {
      return { exitCode: 4, code: "NETWORK_ERROR", message: error.message };
    }
    const status = error.details.status;
    if (
      deprecatedMessage !== undefined &&
      (status === 403 ||
        status === 404 ||
        error.details.code === ErrorCode.FORBIDDEN ||
        error.details.code === ErrorCode.NOT_FOUND)
    ) {
      return { exitCode: 3, code: "DEPRECATED", message: deprecatedMessage };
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

function buildPaginationParams(pagination: {
  readonly limit?: number;
  readonly offset?: number;
}): Record<string, number> | undefined {
  const params: Record<string, number> = {};
  if (pagination.limit !== undefined) params.limit = pagination.limit;
  if (pagination.offset !== undefined) params.offset = pagination.offset;
  return Object.keys(params).length > 0 ? params : undefined;
}

/**
 * Create a {@link RealSpotifyCatalog} adapter backed by a Spotify Web API {@link FetchFn}.
 *
 * @param fetch - Authenticated fetch function (defaults to {@link defaultFetch}).
 * @returns Real Spotify catalog & library port implementations.
 */
export function createRealSpotifyCatalog(fetch: FetchFn = defaultFetch): RealSpotifyCatalog {
  const searchCatalog: SearchCatalog = async (input) => {
    try {
      const params: Record<string, string | number> = {
        q: input.query,
        type: input.types.join(","),
      };
      if (input.limit !== undefined) params.limit = input.limit;
      if (input.offset !== undefined) params.offset = input.offset;
      const data = await fetch("/search", { params });
      return ok(data);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getTrack: GetTrack = async (id) => {
    try {
      return ok(await fetch(`/tracks/${id}`));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getAlbum: GetAlbum = async (id) => {
    try {
      return ok(await fetch(`/albums/${id}`));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listAlbumTracks: ListAlbumTracks = async (id, pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch(`/albums/${id}/tracks`, params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getArtist: GetArtist = async (id) => {
    try {
      return ok(await fetch(`/artists/${id}`));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listArtistAlbums: ListArtistAlbums = async (id, options) => {
    try {
      const params: Record<string, string | number> = {};
      if (options.includeGroups !== undefined && options.includeGroups.length > 0) {
        params.include_groups = options.includeGroups.join(",");
      }
      if (options.limit !== undefined) params.limit = options.limit;
      if (options.offset !== undefined) params.offset = options.offset;
      return ok(await fetch(`/artists/${id}/albums`, Object.keys(params).length > 0 ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getShow: GetShow = async (id) => {
    try {
      return ok(await fetch(`/shows/${id}`));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listShowEpisodes: ListShowEpisodes = async (id, pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch(`/shows/${id}/episodes`, params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getEpisode: GetEpisode = async (id) => {
    try {
      return ok(await fetch(`/episodes/${id}`));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getAudiobook: GetAudiobook = async (id) => {
    try {
      return ok(await fetch(`/audiobooks/${id}`));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listAudiobookChapters: ListAudiobookChapters = async (id, pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch(`/audiobooks/${id}/chapters`, params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const searchTopCatalogItem: SearchTopCatalogItem = async (query, type) => {
    const invalidSearch: CatalogError = {
      exitCode: 3,
      code: "API_ERROR",
      message: "Invalid search response from Spotify",
    };
    try {
      const raw = await fetch("/search", { params: { q: query, type, limit: 10 } });
      if (typeof raw !== "object" || raw === null) return err(invalidSearch);
      const bucketRaw = Reflect.get(raw, PLURAL_PATH[type]);
      const bucket = SearchBucketSchema.safeParse(bucketRaw);
      if (!bucket.success) return err(invalidSearch);
      for (const candidate of bucket.data.items) {
        if (candidate !== null && candidate !== undefined) {
          const summary = parseItemSummary(type, candidate);
          if (summary === undefined) return err(invalidSearch);
          return ok(summary);
        }
      }
      return ok(undefined);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listSavedTracks: ListSavedTracks = async (pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch("/me/tracks", params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listSavedAlbums: ListSavedAlbums = async (pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch("/me/albums", params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listSavedShows: ListSavedShows = async (pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch("/me/shows", params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listSavedEpisodes: ListSavedEpisodes = async (pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch("/me/episodes", params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listSavedAudiobooks: ListSavedAudiobooks = async (pagination) => {
    try {
      const params = buildPaginationParams(pagination);
      return ok(await fetch("/me/audiobooks", params !== undefined ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const listFollowedArtists: ListFollowedArtists = async (pagination) => {
    try {
      const params: Record<string, string | number> = { type: "artist" };
      if (pagination.limit !== undefined) params.limit = pagination.limit;
      if (pagination.after !== undefined) params.after = pagination.after;
      return ok(await fetch("/me/following", { params }));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const saveLibraryItems: SaveLibraryItems = async (uris) => {
    try {
      await fetch("/me/library", { method: "PUT", params: { uris: uris.join(",") } });
      return ok(undefined);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const removeLibraryItems: RemoveLibraryItems = async (uris) => {
    try {
      await fetch("/me/library", { method: "DELETE", params: { uris: uris.join(",") } });
      return ok(undefined);
    } catch (error) {
      return err(mapError(error));
    }
  };

  const lookupCatalogItemSummary: LookupCatalogItemSummary = async (type, id) => {
    try {
      const raw = await fetch(`/${PLURAL_PATH[type]}/${id}`);
      return ok(parseItemSummary(type, raw));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getCurrentUser: GetCurrentUser = async () => {
    try {
      return ok(await fetch("/me"));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getTopItems: GetTopItems = async (input) => {
    try {
      const params: Record<string, string | number> = {};
      if (input.timeRange !== undefined) params.time_range = input.timeRange;
      if (input.limit !== undefined) params.limit = input.limit;
      if (input.offset !== undefined) params.offset = input.offset;
      return ok(await fetch(`/me/top/${input.type}`, Object.keys(params).length > 0 ? { params } : undefined));
    } catch (error) {
      return err(mapError(error));
    }
  };

  const getAudioFeatures: GetAudioFeatures = async (id) => {
    try {
      return ok(await fetch(`/audio-features/${id}`));
    } catch (error) {
      return err(mapError(error, AUDIO_FEATURES_DEPRECATED_MSG));
    }
  };

  const getRecommendations: GetRecommendations = async (input) => {
    try {
      const params: Record<string, string | number> = {};
      if (input.seedTracks !== undefined) params.seed_tracks = input.seedTracks.join(",");
      if (input.seedArtists !== undefined) params.seed_artists = input.seedArtists.join(",");
      if (input.seedGenres !== undefined) params.seed_genres = input.seedGenres.join(",");
      if (input.limit !== undefined) params.limit = input.limit;
      return ok(await fetch("/recommendations", Object.keys(params).length > 0 ? { params } : undefined));
    } catch (error) {
      return err(mapError(error, RECOMMENDATIONS_DEPRECATED_MSG));
    }
  };

  return {
    searchCatalog,
    getTrack,
    getAlbum,
    listAlbumTracks,
    getArtist,
    listArtistAlbums,
    getShow,
    listShowEpisodes,
    getEpisode,
    getAudiobook,
    listAudiobookChapters,
    searchTopCatalogItem,
    listSavedTracks,
    listSavedAlbums,
    listSavedShows,
    listSavedEpisodes,
    listSavedAudiobooks,
    listFollowedArtists,
    saveLibraryItems,
    removeLibraryItems,
    lookupCatalogItemSummary,
    getCurrentUser,
    getTopItems,
    getAudioFeatures,
    getRecommendations,
  };
}
