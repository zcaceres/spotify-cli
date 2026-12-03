import {
  formatAlbumLines,
  formatAlbumTracksLines,
  formatArtistAlbumsLines,
  formatArtistLines,
  formatAudiobookChaptersLines,
  formatAudiobookLines,
  formatAudioFeaturesLines,
  formatEpisodeLines,
  formatFollowedArtistsLines,
  formatLibraryMutationLines,
  formatRecommendationsLines,
  formatSavedAlbumsLines,
  formatSavedAudiobooksLines,
  formatSavedEpisodesLines,
  formatSavedShowsLines,
  formatSavedTracksLines,
  formatSearchResultsLines,
  formatShowEpisodesLines,
  formatShowLines,
  formatTopItemsLines,
  formatTrackLines,
  formatUserProfileLines,
} from "../../src/catalog/format.ts";
import {
  CATALOG_MAX_PAGE_LIMIT,
  type CatalogEntityType,
  type CatalogError,
  type CatalogTarget,
  type LibraryMutationStatus,
  type ResolvedLibraryItem,
} from "../../src/catalog/nouns.ts";
import {
  chunkLibraryUris,
  dedupeLibraryItems,
  parseAlbum,
  parseAlbumTracks,
  parseArtist,
  parseArtistAlbums,
  parseAudiobook,
  parseAudiobookChapters,
  parseAudioFeatures,
  parseCatalogBatchLines,
  parseEpisode,
  parseFollowedArtists,
  parseRecommendations,
  parseSavedAlbums,
  parseSavedAudiobooks,
  parseSavedEpisodes,
  parseSavedShows,
  parseSavedTracks,
  parseSearchResults,
  parseShow,
  parseShowEpisodes,
  parseTopItems,
  parseTrack,
  parseUserProfile,
  validateArtistAlbumGroups,
  validateCatalogPagination,
  validateCatalogTarget,
  validateFollowingPagination,
  validateLibraryInputs,
  validateRecommendationsInput,
  validateSearchInput,
  validateTopInput,
  validateTrackFindInput,
} from "../../src/catalog/verbs.ts";
import type { ItemSummary, ResolvedMatch } from "../../src/shared/entity.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
import { createHarnessCacheSession, rememberSummaries } from "../cache-session.ts";
import type { Command } from "../command.ts";
import type { World } from "../world.ts";

function formatCatalogError(error: CatalogError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}

function parseTextModeFlag(token: string): Result<OutputMode, string> | undefined {
  if (token === "--text" || token === "--text=true") return ok("text");
  if (token === "--text=false") return ok("json");
  if (token.startsWith("--text=")) {
    return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
  }
  return undefined;
}

type ParsedFlagsResult = {
  readonly positionals: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly mode: OutputMode;
};

function parseCommandArgs(
  rawArgs: readonly string[],
  valueFlags: ReadonlySet<string>,
): Result<ParsedFlagsResult, string> {
  const positionals: string[] = [];
  const flags: Record<string, string> = {};
  let mode: OutputMode = "json";

  for (let i = 0; i < rawArgs.length; i++) {
    const token = rawArgs[i];
    if (token === undefined) continue;

    const textFlag = parseTextModeFlag(token);
    if (textFlag !== undefined) {
      if (!textFlag.ok) return textFlag;
      mode = textFlag.value;
      continue;
    }

    if (token.startsWith("--")) {
      const equalsIndex = token.indexOf("=");
      const flagName = equalsIndex === -1 ? token.slice(2) : token.slice(2, equalsIndex);
      if (!valueFlags.has(flagName)) {
        return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
      }
      if (equalsIndex !== -1) {
        flags[flagName] = token.slice(equalsIndex + 1);
      } else {
        const nextToken = rawArgs[i + 1];
        if (nextToken === undefined) {
          return err(`[1/INVALID_ARGUMENT] Missing value for --${flagName}`);
        }
        flags[flagName] = nextToken;
        i += 1;
      }
      continue;
    }

    positionals.push(token);
  }

  return ok({ positionals, flags, mode });
}

async function resolveCatalogTarget(
  target: CatalogTarget,
  entityType: CatalogEntityType,
  world: World,
): Promise<Result<{ readonly id: string; readonly searched?: readonly ResolvedMatch[] }, string>> {
  switch (target.kind) {
    case "id":
      return ok({ id: target.id });
    case "query": {
      const found = await world.spotifyApi.searchTopCatalogItem(target.query, entityType);
      if (!found.ok) return err(formatCatalogError(found.error));
      if (found.value === undefined) {
        return err(`[3/NOT_FOUND] No ${entityType} found matching "${target.query}"`);
      }
      return ok({
        id: found.value.id,
        searched: [{ query: target.query, match: found.value }],
      });
    }
    default:
      return target satisfies never;
  }
}

/** Domain command: `search <query> [--type <types>] [--limit <1-50>] [--offset <n>] [--text]`. */
export const searchCmd: Command = {
  kind: "domain",
  usage: "search <query> [--type track,album,...] [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "search the Spotify catalog across one or more entity types (CL-1)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["type", "limit", "offset"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    const query = positionals.join(" ");

    const validated = validateSearchInput({
      query,
      ...(flags.type !== undefined ? { type: flags.type } : {}),
      ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
      ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
    });
    if (!validated.ok) return err(formatCatalogError(validated.error));

    const fetched = await world.spotifyApi.searchCatalog(validated.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const results = parseSearchResults(fetched.value, validated.value.query, validated.value.types);
    if (!results.ok) return err(formatCatalogError(results.error));
    return ok(formatSearchResultsLines(results.value, mode));
  },
};

/** Domain command: `track <target> [--text]`. */
export const trackCmd: Command = {
  kind: "domain",
  usage: "track <id|uri|url|query> [--text[=true|false]]",
  summary: "get normalized track details by URI, URL, ID, or search query (CL-2)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "track", "Usage: spotify track <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "track", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getTrack(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseTrack(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [
      {
        type: "track",
        id: parsed.value.id,
        name: parsed.value.name,
        artist: parsed.value.artists.join(", "),
        album: parsed.value.album,
      },
    ]);
    return ok(formatTrackLines(parsed.value, mode));
  },
};

/** Domain command: `track-find --title <title> --artist <artist> [--text]`. */
export const trackFindCmd: Command = {
  kind: "domain",
  usage: "track-find --title <title> --artist <artist> [--text[=true|false]]",
  summary: "find canonical track by exact title and artist (CL-2)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["title", "artist"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 0) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[0]}`);
    }

    const validated = validateTrackFindInput({
      ...(flags.title !== undefined ? { title: flags.title } : {}),
      ...(flags.artist !== undefined ? { artist: flags.artist } : {}),
    });
    if (!validated.ok) return err(formatCatalogError(validated.error));

    const searched = await world.spotifyApi.searchCatalog({
      query: validated.value.query,
      types: ["track"],
      limit: 10,
    });
    if (!searched.ok) return err(formatCatalogError(searched.error));

    const parsedSearch = parseSearchResults(searched.value, validated.value.query, ["track"]);
    if (!parsedSearch.ok) return err(formatCatalogError(parsedSearch.error));

    const topMatch = parsedSearch.value.tracks?.items[0];
    if (topMatch === undefined) {
      return err(
        `[3/NOT_FOUND] No track found for title="${validated.value.title}" artist="${validated.value.artist}"`,
      );
    }

    const fetched = await world.spotifyApi.getTrack(topMatch.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseTrack(fetched.value);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [
      {
        type: "track",
        id: parsed.value.id,
        name: parsed.value.name,
        artist: parsed.value.artists.join(", "),
        album: parsed.value.album,
      },
    ]);
    return ok(formatTrackLines(parsed.value, mode));
  },
};

/** Domain command: `album <target> [--text]`. */
export const albumCmd: Command = {
  kind: "domain",
  usage: "album <id|uri|url|query> [--text[=true|false]]",
  summary: "get normalized album details by URI, URL, ID, or search query (CL-3)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "album", "Usage: spotify album <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "album", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getAlbum(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseAlbum(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [
      {
        type: "album",
        id: parsed.value.id,
        name: parsed.value.name,
        artist: parsed.value.artists.join(", "),
      },
    ]);
    return ok(formatAlbumLines(parsed.value, mode));
  },
};

/** Domain command: `album-tracks <target> [--limit <1-50>] [--offset <n>] [--text]`. */
export const albumTracksCmd: Command = {
  kind: "domain",
  usage: "album-tracks <id|uri|url|query> [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "list tracks in an album with pagination (CL-3)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["limit", "offset"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "album", "Usage: spotify album tracks <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const pagination = validateCatalogPagination(
      {
        ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
        ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) return err(formatCatalogError(pagination.error));

    const resolved = await resolveCatalogTarget(target.value, "album", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.listAlbumTracks(resolved.value.id, pagination.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseAlbumTracks(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    if (resolved.value.searched !== undefined) {
      await rememberSummaries(
        world,
        resolved.value.searched.map((entry) => entry.match),
      );
    }
    return ok(formatAlbumTracksLines(parsed.value, mode));
  },
};

/** Domain command: `artist <target> [--text]`. */
export const artistCmd: Command = {
  kind: "domain",
  usage: "artist <id|uri|url|query> [--text[=true|false]]",
  summary: "get normalized artist details by URI, URL, ID, or search query (CL-4)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "artist", "Usage: spotify artist <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "artist", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getArtist(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseArtist(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [{ type: "artist", id: parsed.value.id, name: parsed.value.name }]);
    return ok(formatArtistLines(parsed.value, mode));
  },
};

/** Domain command: `artist-albums <target> [--include-groups <groups>] [--limit <1-50>] [--offset <n>] [--text]`. */
export const artistAlbumsCmd: Command = {
  kind: "domain",
  usage:
    "artist-albums <id|uri|url|query> [--include-groups album,single,appears_on,compilation] [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "list albums for an artist with optional --include-groups filter (CL-4)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["include-groups", "limit", "offset"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "artist", "Usage: spotify artist albums <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const includeGroups = validateArtistAlbumGroups(flags["include-groups"]);
    if (!includeGroups.ok) return err(formatCatalogError(includeGroups.error));

    const pagination = validateCatalogPagination(
      {
        ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
        ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) return err(formatCatalogError(pagination.error));

    const resolved = await resolveCatalogTarget(target.value, "artist", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.listArtistAlbums(resolved.value.id, {
      ...pagination.value,
      ...(includeGroups.value !== undefined ? { includeGroups: includeGroups.value } : {}),
    });
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseArtistAlbums(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    if (resolved.value.searched !== undefined) {
      await rememberSummaries(
        world,
        resolved.value.searched.map((entry) => entry.match),
      );
    }
    return ok(formatArtistAlbumsLines(parsed.value, mode));
  },
};

/** Domain command: `show <target> [--text]`. */
export const showCmd: Command = {
  kind: "domain",
  usage: "show <id|uri|url|query> [--text[=true|false]]",
  summary: "get normalized podcast show details by URI, URL, ID, or search query (CL-5)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "show", "Usage: spotify show <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "show", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getShow(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseShow(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [
      {
        type: "show",
        id: parsed.value.id,
        name: parsed.value.name,
        publisher: parsed.value.publisher,
      },
    ]);
    return ok(formatShowLines(parsed.value, mode));
  },
};

/** Domain command: `show-episodes <target> [--limit <1-50>] [--offset <n>] [--text]`. */
export const showEpisodesCmd: Command = {
  kind: "domain",
  usage: "show-episodes <id|uri|url|query> [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "list episodes for a podcast show with pagination (CL-5)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["limit", "offset"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "show", "Usage: spotify show episodes <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const pagination = validateCatalogPagination(
      {
        ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
        ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) return err(formatCatalogError(pagination.error));

    const resolved = await resolveCatalogTarget(target.value, "show", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.listShowEpisodes(resolved.value.id, pagination.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseShowEpisodes(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    if (resolved.value.searched !== undefined) {
      await rememberSummaries(
        world,
        resolved.value.searched.map((entry) => entry.match),
      );
    }
    return ok(formatShowEpisodesLines(parsed.value, mode));
  },
};

/** Domain command: `episode <target> [--text]`. */
export const episodeCmd: Command = {
  kind: "domain",
  usage: "episode <id|uri|url|query> [--text[=true|false]]",
  summary: "get normalized podcast episode details by URI, URL, ID, or search query (CL-6)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "episode", "Usage: spotify episode <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "episode", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getEpisode(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseEpisode(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [
      {
        type: "episode",
        id: parsed.value.id,
        name: parsed.value.name,
        show: parsed.value.show ?? "unknown",
      },
    ]);
    return ok(formatEpisodeLines(parsed.value, mode));
  },
};

/** Domain command: `audiobook <target> [--text]`. */
export const audiobookCmd: Command = {
  kind: "domain",
  usage: "audiobook <id|uri|url|query> [--text[=true|false]]",
  summary: "get normalized audiobook details by URI, URL, ID, or search query (CL-7)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "audiobook", "Usage: spotify audiobook <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "audiobook", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getAudiobook(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseAudiobook(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    await rememberSummaries(world, [
      {
        type: "audiobook",
        id: parsed.value.id,
        name: parsed.value.name,
        authors: parsed.value.authors.length > 0 ? parsed.value.authors.join(", ") : "unknown",
      },
    ]);
    return ok(formatAudiobookLines(parsed.value, mode));
  },
};

/** Domain command: `audiobook-chapters <target> [--limit <1-50>] [--offset <n>] [--text]`. */
export const audiobookChaptersCmd: Command = {
  kind: "domain",
  usage: "audiobook-chapters <id|uri|url|query> [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "list chapters for an audiobook with pagination (CL-7)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["limit", "offset"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(
      positionals[0],
      "audiobook",
      "Usage: spotify audiobook chapters <id|uri|url|query>",
    );
    if (!target.ok) return err(formatCatalogError(target.error));

    const pagination = validateCatalogPagination(
      {
        ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
        ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) return err(formatCatalogError(pagination.error));

    const resolved = await resolveCatalogTarget(target.value, "audiobook", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.listAudiobookChapters(resolved.value.id, pagination.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseAudiobookChapters(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    if (resolved.value.searched !== undefined) {
      await rememberSummaries(
        world,
        resolved.value.searched.map((entry) => entry.match),
      );
    }
    return ok(formatAudiobookChaptersLines(parsed.value, mode));
  },
};

function makeSavedCommand(
  entityName: string,
  fetchPage: (
    world: World,
    pagination: { readonly limit?: number; readonly offset?: number },
  ) => Promise<Result<unknown, CatalogError>>,
  parseAndFormat: (raw: unknown, mode: OutputMode) => Result<readonly string[], CatalogError>,
): Command {
  return {
    kind: "domain",
    usage: `${entityName}-saved [--limit <1-50>] [--offset <n>] [--text[=true|false]]`,
    summary: `list saved ${entityName}s with pagination (CL-8)`,
    run: async (args, world) => {
      const parsedArgs = parseCommandArgs(args, new Set(["limit", "offset"]));
      if (!parsedArgs.ok) return parsedArgs;
      const { positionals, flags, mode } = parsedArgs.value;
      if (positionals.length > 0) {
        return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[0]}`);
      }

      const pagination = validateCatalogPagination(
        {
          ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
          ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
        },
        CATALOG_MAX_PAGE_LIMIT,
      );
      if (!pagination.ok) return err(formatCatalogError(pagination.error));

      const fetched = await fetchPage(world, pagination.value);
      if (!fetched.ok) return err(formatCatalogError(fetched.error));

      const formatted = parseAndFormat(fetched.value, mode);
      if (!formatted.ok) return err(formatCatalogError(formatted.error));
      return ok(formatted.value);
    },
  };
}

/** Domain command: `track-saved [--limit <1-50>] [--offset <n>] [--text]`. */
export const trackSavedCmd: Command = makeSavedCommand(
  "track",
  (world, pagination) => world.spotifyApi.listSavedTracks(pagination),
  (raw, mode) => {
    const parsed = parseSavedTracks(raw);
    return parsed.ok ? ok(formatSavedTracksLines(parsed.value, mode)) : parsed;
  },
);

/** Domain command: `album-saved [--limit <1-50>] [--offset <n>] [--text]`. */
export const albumSavedCmd: Command = makeSavedCommand(
  "album",
  (world, pagination) => world.spotifyApi.listSavedAlbums(pagination),
  (raw, mode) => {
    const parsed = parseSavedAlbums(raw);
    return parsed.ok ? ok(formatSavedAlbumsLines(parsed.value, mode)) : parsed;
  },
);

/** Domain command: `show-saved [--limit <1-50>] [--offset <n>] [--text]`. */
export const showSavedCmd: Command = makeSavedCommand(
  "show",
  (world, pagination) => world.spotifyApi.listSavedShows(pagination),
  (raw, mode) => {
    const parsed = parseSavedShows(raw);
    return parsed.ok ? ok(formatSavedShowsLines(parsed.value, mode)) : parsed;
  },
);

/** Domain command: `episode-saved [--limit <1-50>] [--offset <n>] [--text]`. */
export const episodeSavedCmd: Command = makeSavedCommand(
  "episode",
  (world, pagination) => world.spotifyApi.listSavedEpisodes(pagination),
  (raw, mode) => {
    const parsed = parseSavedEpisodes(raw);
    return parsed.ok ? ok(formatSavedEpisodesLines(parsed.value, mode)) : parsed;
  },
);

/** Domain command: `audiobook-saved [--limit <1-50>] [--offset <n>] [--text]`. */
export const audiobookSavedCmd: Command = makeSavedCommand(
  "audiobook",
  (world, pagination) => world.spotifyApi.listSavedAudiobooks(pagination),
  (raw, mode) => {
    const parsed = parseSavedAudiobooks(raw);
    return parsed.ok ? ok(formatSavedAudiobooksLines(parsed.value, mode)) : parsed;
  },
);

/** Domain command: `artist-following [--limit <1-50>] [--after <artist_id>] [--text]`. */
export const artistFollowingCmd: Command = {
  kind: "domain",
  usage: "artist-following [--limit <1-50>] [--after <artist_id>] [--text[=true|false]]",
  summary: "list followed artists with cursor pagination (CL-8)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["limit", "after"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 0) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[0]}`);
    }

    const pagination = validateFollowingPagination({
      ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
      ...(flags.after !== undefined ? { after: flags.after } : {}),
    });
    if (!pagination.ok) return err(formatCatalogError(pagination.error));

    const fetched = await world.spotifyApi.listFollowedArtists(pagination.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseFollowedArtists(fetched.value);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    return ok(formatFollowedArtistsLines(parsed.value, mode));
  },
};

async function enrichLibraryItems(
  items: readonly ResolvedLibraryItem[],
  world: World,
): Promise<readonly ItemSummary[] | undefined> {
  if (items.length === 0) return undefined;
  const cache = createHarnessCacheSession(world);
  const summaries: ItemSummary[] = [];
  for (const item of items) {
    if (item.summary !== undefined) {
      await cache.put(item.summary);
      summaries.push(item.summary);
      continue;
    }
    const cached = await cache.get(item.type, item.id);
    if (cached !== undefined) {
      summaries.push(cached);
      continue;
    }
    try {
      const looked = await world.spotifyApi.lookupCatalogItemSummary(item.type, item.id);
      if (!looked.ok || looked.value === undefined) {
        await cache.flush();
        return undefined;
      }
      await cache.put(looked.value);
      summaries.push(looked.value);
    } catch {
      await cache.flush();
      return undefined;
    }
  }
  await cache.flush();
  return summaries;
}

function makeLibraryMutationCommand(
  entityType: CatalogEntityType,
  action: "save" | "remove" | "follow" | "unfollow",
  status: LibraryMutationStatus,
): Command {
  const usage = `Usage: spotify ${entityType} ${action} [<item>...] [--uris-file <path>] [-]`;
  return {
    kind: "domain",
    usage: `${entityType}-${action} [<item>...] [--uris-file <path>] [-] [--text[=true|false]]`,
    summary: `${action} ${entityType}s via /me/library with 40-URI chunking and enrichment (CL-9)`,
    run: async (args, world) => {
      const parsedArgs = parseCommandArgs(args, new Set(["uris-file"]));
      if (!parsedArgs.ok) return parsedArgs;
      const { positionals, flags, mode } = parsedArgs.value;

      const rawItems: string[] = [];
      let stdinConsumed = false;
      for (const token of positionals) {
        if (token === "-") {
          if (!stdinConsumed) {
            stdinConsumed = true;
            const stdinResult = await world.terminal.readStdin();
            if (!stdinResult.ok) {
              return err(`[1/INVALID_ARGUMENT] ${stdinResult.error.message}`);
            }
            rawItems.push(...parseCatalogBatchLines(stdinResult.value));
          }
          continue;
        }
        rawItems.push(token);
      }

      if (flags["uris-file"] !== undefined) {
        const fileResult = await world.store.readTextFile(flags["uris-file"]);
        if (!fileResult.ok) {
          return err(`[1/INVALID_ARGUMENT] Cannot read --uris-file: ${flags["uris-file"]}`);
        }
        rawItems.push(...parseCatalogBatchLines(fileResult.value));
      }

      const validated = validateLibraryInputs(rawItems, entityType, usage);
      if (!validated.ok) return err(formatCatalogError(validated.error));

      const resolvedItems: ResolvedLibraryItem[] = [];
      const searched: ResolvedMatch[] = [];
      for (const input of validated.value) {
        switch (input.kind) {
          case "id":
            resolvedItems.push({ type: entityType, id: input.id, uri: input.uri });
            break;
          case "query": {
            const found = await world.spotifyApi.searchTopCatalogItem(input.query, entityType);
            if (!found.ok) return err(formatCatalogError(found.error));
            if (found.value === undefined) {
              return err(`[3/NOT_FOUND] No ${entityType} found matching "${input.query}"`);
            }
            resolvedItems.push({
              type: entityType,
              id: found.value.id,
              uri: `spotify:${entityType}:${found.value.id}`,
              summary: found.value,
            });
            searched.push({ query: input.query, match: found.value });
            break;
          }
          default:
            return input satisfies never;
        }
      }

      const deduped = dedupeLibraryItems(resolvedItems);
      const uris = deduped.map((item) => item.uri);
      const ids = deduped.map((item) => item.id);
      const chunks = chunkLibraryUris(uris);
      const isPut = action === "save" || action === "follow";
      for (const chunk of chunks) {
        const step = isPut
          ? await world.spotifyApi.saveLibraryItems(chunk)
          : await world.spotifyApi.removeLibraryItems(chunk);
        if (!step.ok) return err(formatCatalogError(step.error));
      }

      const enriched = await enrichLibraryItems(deduped, world);
      return ok(
        formatLibraryMutationLines(
          {
            status,
            uris,
            ids,
            ...(enriched !== undefined ? { items: enriched } : {}),
            ...(searched.length > 0 ? { searched } : {}),
          },
          mode,
        ),
      );
    },
  };
}

/** Domain command: `track-save`. */
export const trackSaveCmd: Command = makeLibraryMutationCommand("track", "save", "saved");
/** Domain command: `track-remove`. */
export const trackRemoveCmd: Command = makeLibraryMutationCommand("track", "remove", "removed");
/** Domain command: `album-save`. */
export const albumSaveCmd: Command = makeLibraryMutationCommand("album", "save", "saved");
/** Domain command: `album-remove`. */
export const albumRemoveCmd: Command = makeLibraryMutationCommand("album", "remove", "removed");
/** Domain command: `show-save`. */
export const showSaveCmd: Command = makeLibraryMutationCommand("show", "save", "saved");
/** Domain command: `show-remove`. */
export const showRemoveCmd: Command = makeLibraryMutationCommand("show", "remove", "removed");
/** Domain command: `episode-save`. */
export const episodeSaveCmd: Command = makeLibraryMutationCommand("episode", "save", "saved");
/** Domain command: `episode-remove`. */
export const episodeRemoveCmd: Command = makeLibraryMutationCommand("episode", "remove", "removed");
/** Domain command: `audiobook-save`. */
export const audiobookSaveCmd: Command = makeLibraryMutationCommand("audiobook", "save", "saved");
/** Domain command: `audiobook-remove`. */
export const audiobookRemoveCmd: Command = makeLibraryMutationCommand("audiobook", "remove", "removed");
/** Domain command: `artist-follow`. */
export const artistFollowCmd: Command = makeLibraryMutationCommand("artist", "follow", "followed");
/** Domain command: `artist-unfollow`. */
export const artistUnfollowCmd: Command = makeLibraryMutationCommand("artist", "unfollow", "unfollowed");

/** Domain command: `user-me [--text]`. */
export const userMeCmd: Command = {
  kind: "domain",
  usage: "user-me [--text[=true|false]]",
  summary: "get the current authenticated user's profile (CL-10)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 0) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[0]}`);
    }

    const fetched = await world.spotifyApi.getCurrentUser();
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseUserProfile(fetched.value);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    return ok(formatUserProfileLines(parsed.value, mode));
  },
};

/** Domain command: `user-top <artists|tracks> [--time-range <range>] [--limit <1-50>] [--offset <n>] [--text]`. */
export const userTopCmd: Command = {
  kind: "domain",
  usage:
    "user-top <artists|tracks> [--time-range short|medium|long] [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "list current user's top artists or tracks (CL-10)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["time-range", "limit", "offset"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const validated = validateTopInput({
      ...(positionals[0] !== undefined ? { type: positionals[0] } : {}),
      ...(flags["time-range"] !== undefined ? { timeRange: flags["time-range"] } : {}),
      ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
      ...(flags.offset !== undefined ? { offset: flags.offset } : {}),
    });
    if (!validated.ok) return err(formatCatalogError(validated.error));

    const fetched = await world.spotifyApi.getTopItems(validated.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseTopItems(fetched.value, validated.value.type);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    return ok(formatTopItemsLines(parsed.value, mode));
  },
};

/** Domain command: `track-features <target> [--text]`. */
export const trackFeaturesCmd: Command = {
  kind: "domain",
  usage: "track-features <id|uri|url|query> [--text[=true|false]]",
  summary: "get deprecated track audio features (403/404 -> DEPRECATED) (CL-11)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set());
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, mode } = parsedArgs.value;
    if (positionals.length > 1) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[1]}`);
    }

    const target = validateCatalogTarget(positionals[0], "track", "Usage: spotify track features <id|uri|url|query>");
    if (!target.ok) return err(formatCatalogError(target.error));

    const resolved = await resolveCatalogTarget(target.value, "track", world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getAudioFeatures(resolved.value.id);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseAudioFeatures(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    if (resolved.value.searched !== undefined) {
      await rememberSummaries(
        world,
        resolved.value.searched.map((entry) => entry.match),
      );
    }
    return ok(formatAudioFeaturesLines(parsed.value, mode));
  },
};

/** Domain command: `track-recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>] [--text]`. */
export const trackRecommendationsCmd: Command = {
  kind: "domain",
  usage:
    "track-recommendations [--seed-tracks <ids>] [--seed-artists <ids>] [--seed-genres <genres>] [--limit <1-100>] [--text[=true|false]]",
  summary: "get deprecated track recommendations (403/404 -> DEPRECATED) (CL-11)",
  run: async (args, world) => {
    const parsedArgs = parseCommandArgs(args, new Set(["seed-tracks", "seed-artists", "seed-genres", "limit"]));
    if (!parsedArgs.ok) return parsedArgs;
    const { positionals, flags, mode } = parsedArgs.value;
    if (positionals.length > 0) {
      return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${positionals[0]}`);
    }

    const validated = validateRecommendationsInput({
      ...(flags["seed-tracks"] !== undefined ? { seedTracks: flags["seed-tracks"] } : {}),
      ...(flags["seed-artists"] !== undefined ? { seedArtists: flags["seed-artists"] } : {}),
      ...(flags["seed-genres"] !== undefined ? { seedGenres: flags["seed-genres"] } : {}),
      ...(flags.limit !== undefined ? { limit: flags.limit } : {}),
    });
    if (!validated.ok) return err(formatCatalogError(validated.error));

    const fetched = await world.spotifyApi.getRecommendations(validated.value);
    if (!fetched.ok) return err(formatCatalogError(fetched.error));

    const parsed = parseRecommendations(fetched.value);
    if (!parsed.ok) return err(formatCatalogError(parsed.error));
    return ok(formatRecommendationsLines(parsed.value, mode));
  },
};
