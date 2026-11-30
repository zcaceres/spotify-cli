import {
  type CatalogOutputMode,
  formatAlbumLines,
  formatAlbumTracksLines,
  formatArtistAlbumsLines,
  formatArtistLines,
  formatAudiobookChaptersLines,
  formatAudiobookLines,
  formatEpisodeLines,
  formatSearchResultsLines,
  formatShowEpisodesLines,
  formatShowLines,
  formatTrackLines,
} from "../../src/catalog/format.ts";
import {
  CATALOG_MAX_PAGE_LIMIT,
  type CatalogEntityType,
  type CatalogError,
  type CatalogTarget,
} from "../../src/catalog/nouns.ts";
import {
  parseAlbum,
  parseAlbumTracks,
  parseArtist,
  parseArtistAlbums,
  parseAudiobook,
  parseAudiobookChapters,
  parseEpisode,
  parseSearchResults,
  parseShow,
  parseShowEpisodes,
  parseTrack,
  validateArtistAlbumGroups,
  validateCatalogPagination,
  validateCatalogTarget,
  validateSearchInput,
  validateTrackFindInput,
} from "../../src/catalog/verbs.ts";
import type { ResolvedMatch } from "../../src/shared/entity.ts";
import { err, ok, type Result } from "../../src/shared/types.ts";
import type { Command } from "../command.ts";
import type { World } from "../world.ts";

function formatCatalogError(error: CatalogError): string {
  return `[${error.exitCode}/${error.code}] ${error.message}`;
}

function parseTextModeFlag(token: string): Result<CatalogOutputMode, string> | undefined {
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
  readonly mode: CatalogOutputMode;
};

function parseCommandArgs(
  rawArgs: readonly string[],
  valueFlags: ReadonlySet<string>,
): Result<ParsedFlagsResult, string> {
  const positionals: string[] = [];
  const flags: Record<string, string> = {};
  let mode: CatalogOutputMode = "json";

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
      limit: 1,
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
    return ok(formatAudiobookChaptersLines(parsed.value, mode));
  },
};
