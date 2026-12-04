/**
 * CLI command handlers for Catalog & Library operations (`search`, `track`, `album`, `artist`, `show`, `episode`,
 * `audiobook`, `user`, and top-level shortcuts `me`, `top`, `follow`, `unfollow`, `following`).
 *
 * Delegates all domain validation and parsing to `src/catalog/` verbs and wires the real Spotify Web API catalog
 * adapter at the edge (CL-1..CL-12, D2, D3, D6, D10, D13, D43).
 *
 * @module
 */

import { readFileSync } from "node:fs";
import {
  CATALOG_MAX_PAGE_LIMIT,
  type CatalogEntityType,
  type CatalogError,
  type CatalogTarget,
  type LibraryMutationStatus,
  type ResolvedLibraryItem,
} from "../catalog/nouns.ts";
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
} from "../catalog/verbs.ts";
import { apiError, argsError, ErrorCode, networkError, type SpotifyCliError } from "../errors.js";
import {
  type CreateCacheSession,
  createRealCacheSessionFactory,
  rememberCacheSummaries,
} from "../integrations/local-store/real-cache.ts";
import { createRealSpotifyCatalog, type RealSpotifyCatalog } from "../integrations/spotify-api/real-catalog.ts";
import { output as defaultOutput } from "../output.js";
import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";
import type { CommandHandler } from "./index.js";

/** Injectable runtime dependencies for {@link createCatalogCommands}. */
export interface CatalogCommandDeps {
  /** Spotify Web API catalog & library port implementation. */
  readonly catalog: RealSpotifyCatalog;
  /** UTF-8 file reader for `--uris-file` (defaults to `fs.readFileSync`). */
  readonly readFile: (path: string) => string;
  /** Stdin reader for `-` batch input (defaults to reading fd 0). */
  readonly readStdin: () => string;
  /** Structured CLI output sink (defaults to {@link defaultOutput}). */
  readonly writeOutput: (data: unknown) => void;
  /** Per-command Metadata Cache session factory (defaults to real `~/.spotify-cli/cache.json`). */
  readonly createCacheSession: CreateCacheSession;
}

/** Complete set of catalog, library, follow, user, and deprecated CLI handlers produced by {@link createCatalogCommands}. */
export interface CatalogCommands {
  /** Handles `spotify search <query> [--type ...] [--limit N] [--offset N]`. */
  readonly searchCommand: CommandHandler;
  /** Handles `spotify track <target>`. */
  readonly trackCommand: CommandHandler;
  /** Handles `spotify track find --title <title> --artist <artist>`. */
  readonly trackFindCommand: CommandHandler;
  /** Handles `spotify track saved [--limit N] [--offset N]`. */
  readonly savedTracksCommand: CommandHandler;
  /** Handles `spotify track save [<item>...] [--uris-file <path>] [-]`. */
  readonly saveTracksCommand: CommandHandler;
  /** Handles `spotify track remove [<item>...] [--uris-file <path>] [-]`. */
  readonly removeTracksCommand: CommandHandler;
  /** Handles `spotify track features <target>`. */
  readonly audioFeaturesCommand: CommandHandler;
  /** Handles `spotify track recommendations [--seed-tracks ...] [--seed-artists ...] [--seed-genres ...] [--limit N]`. */
  readonly recommendationsCommand: CommandHandler;
  /** Handles `spotify album <target>`. */
  readonly albumCommand: CommandHandler;
  /** Handles `spotify album tracks <target> [--limit N] [--offset N]`. */
  readonly albumTracksCommand: CommandHandler;
  /** Handles `spotify album saved [--limit N] [--offset N]`. */
  readonly savedAlbumsCommand: CommandHandler;
  /** Handles `spotify album save [<item>...] [--uris-file <path>] [-]`. */
  readonly saveAlbumsCommand: CommandHandler;
  /** Handles `spotify album remove [<item>...] [--uris-file <path>] [-]`. */
  readonly removeAlbumsCommand: CommandHandler;
  /** Handles `spotify artist <target>`. */
  readonly artistCommand: CommandHandler;
  /** Handles `spotify artist albums <target> [--include-groups ...] [--limit N] [--offset N]`. */
  readonly artistAlbumsCommand: CommandHandler;
  /** Handles `spotify artist following` and top-level `spotify following`. */
  readonly followingCommand: CommandHandler;
  /** Handles `spotify artist follow` and top-level `spotify follow`. */
  readonly followCommand: CommandHandler;
  /** Handles `spotify artist unfollow` and top-level `spotify unfollow`. */
  readonly unfollowCommand: CommandHandler;
  /** Handles `spotify show <target>`. */
  readonly showCommand: CommandHandler;
  /** Handles `spotify show episodes <target> [--limit N] [--offset N]`. */
  readonly showEpisodesCommand: CommandHandler;
  /** Handles `spotify show saved [--limit N] [--offset N]`. */
  readonly savedShowsCommand: CommandHandler;
  /** Handles `spotify show save [<item>...] [--uris-file <path>] [-]`. */
  readonly saveShowsCommand: CommandHandler;
  /** Handles `spotify show remove [<item>...] [--uris-file <path>] [-]`. */
  readonly removeShowsCommand: CommandHandler;
  /** Handles `spotify episode <target>`. */
  readonly episodeCommand: CommandHandler;
  /** Handles `spotify episode saved [--limit N] [--offset N]`. */
  readonly savedEpisodesCommand: CommandHandler;
  /** Handles `spotify episode save [<item>...] [--uris-file <path>] [-]`. */
  readonly saveEpisodesCommand: CommandHandler;
  /** Handles `spotify episode remove [<item>...] [--uris-file <path>] [-]`. */
  readonly removeEpisodesCommand: CommandHandler;
  /** Handles `spotify audiobook <target>`. */
  readonly audiobookCommand: CommandHandler;
  /** Handles `spotify audiobook chapters <target> [--limit N] [--offset N]`. */
  readonly audiobookChaptersCommand: CommandHandler;
  /** Handles `spotify audiobook saved [--limit N] [--offset N]`. */
  readonly savedAudiobooksCommand: CommandHandler;
  /** Handles `spotify audiobook save [<item>...] [--uris-file <path>] [-]`. */
  readonly saveAudiobooksCommand: CommandHandler;
  /** Handles `spotify audiobook remove [<item>...] [--uris-file <path>] [-]`. */
  readonly removeAudiobooksCommand: CommandHandler;
  /** Handles `spotify user me` and top-level `spotify me`. */
  readonly meCommand: CommandHandler;
  /** Handles `spotify user top <artists|tracks>` and top-level `spotify top <artists|tracks>`. */
  readonly topCommand: CommandHandler;
}

function catalogErrorToCli(error: CatalogError): SpotifyCliError {
  if (error.exitCode === 1) {
    return argsError(error.message, ErrorCode.INVALID_ARGUMENT);
  }
  if (error.exitCode === 4) {
    return networkError(error.message);
  }
  switch (error.code) {
    case "NOT_FOUND":
      return apiError(error.message, { code: ErrorCode.NOT_FOUND });
    case "FORBIDDEN":
      return apiError(error.message, { code: ErrorCode.FORBIDDEN });
    case "RATE_LIMITED":
      return apiError(error.message, { code: ErrorCode.RATE_LIMITED, status: 429 });
    case "DEPRECATED":
      return apiError(error.message, { code: ErrorCode.DEPRECATED, deprecated: true });
    case "API_ERROR":
      return apiError(error.message, { code: ErrorCode.API_ERROR });
    case "INVALID_ARGUMENT":
      return argsError(error.message, ErrorCode.INVALID_ARGUMENT);
    case "NETWORK_ERROR":
      return networkError(error.message);
    default:
      return error.code satisfies never;
  }
}

function rejectUnsupportedFlags(flags: Record<string, string>, allowed: ReadonlySet<string>): void {
  for (const key of Object.keys(flags)) {
    if (!allowed.has(key)) {
      throw argsError(`Unknown argument: --${key}`, ErrorCode.INVALID_ARGUMENT);
    }
  }
}

function rejectExtraPositionals(positional: readonly string[], maxCount: number): void {
  const extra = positional[maxCount];
  if (extra !== undefined) {
    throw argsError(`Unexpected argument: ${extra}`, ErrorCode.INVALID_ARGUMENT);
  }
}

function defaultDeps(): CatalogCommandDeps {
  return {
    catalog: createRealSpotifyCatalog(),
    readFile: (path) => readFileSync(path, "utf8"),
    readStdin: () => readFileSync(0, "utf8"),
    writeOutput: defaultOutput,
    createCacheSession: createRealCacheSessionFactory(),
  };
}

function expandBatchInputs(
  positionals: readonly string[],
  urisFile: string | undefined,
  deps: CatalogCommandDeps,
): readonly string[] {
  const collected: string[] = [];
  let stdinConsumed = false;

  for (const token of positionals) {
    if (token === "-") {
      if (!stdinConsumed) {
        stdinConsumed = true;
        let stdinText: string;
        try {
          stdinText = deps.readStdin();
        } catch {
          throw argsError("Cannot read stdin", ErrorCode.INVALID_ARGUMENT);
        }
        collected.push(...parseCatalogBatchLines(stdinText));
      }
      continue;
    }
    collected.push(token);
  }

  if (urisFile !== undefined) {
    let content: string;
    try {
      content = deps.readFile(urisFile);
    } catch {
      throw argsError(`Cannot read --uris-file: ${urisFile}`, ErrorCode.INVALID_ARGUMENT);
    }
    collected.push(...parseCatalogBatchLines(content));
  }

  return collected;
}

async function resolveCatalogTarget(
  target: CatalogTarget,
  entityType: CatalogEntityType,
  deps: CatalogCommandDeps,
): Promise<{ readonly id: string; readonly searched?: readonly ResolvedMatch[] }> {
  switch (target.kind) {
    case "id":
      return { id: target.id };
    case "query": {
      const found = await deps.catalog.searchTopCatalogItem(target.query, entityType);
      if (!found.ok) throw catalogErrorToCli(found.error);
      if (found.value === undefined) {
        throw apiError(`No ${entityType} found matching "${target.query}"`, { code: ErrorCode.NOT_FOUND });
      }
      return {
        id: found.value.id,
        searched: [{ query: target.query, match: found.value }],
      };
    }
    default:
      return target satisfies never;
  }
}

async function enrichLibraryItems(
  items: readonly ResolvedLibraryItem[],
  deps: CatalogCommandDeps,
  noCache: boolean,
): Promise<readonly ItemSummary[] | undefined> {
  if (items.length === 0) return undefined;
  const cache = deps.createCacheSession(noCache);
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
      const looked = await deps.catalog.lookupCatalogItemSummary(item.type, item.id);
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

/**
 * Create the complete set of Catalog & Library CLI command handlers backed by injected ports (CL-1..CL-12).
 *
 * @param injectedDeps - Optional port overrides (defaults to real Spotify Web API catalog adapter and fs/stdio).
 * @returns Command handlers for all catalog, library, follow, user, and deprecated CLI commands.
 */
export function createCatalogCommands(injectedDeps?: Partial<CatalogCommandDeps>): CatalogCommands {
  const getDeps = (): CatalogCommandDeps => ({
    ...defaultDeps(),
    ...injectedDeps,
  });

  const searchCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["type", "limit", "offset"]));
    const deps = getDeps();
    const validated = validateSearchInput({
      query: args.positional.join(" "),
      ...(args.flags.type !== undefined ? { type: args.flags.type } : {}),
      ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
      ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
    });
    if (!validated.ok) throw catalogErrorToCli(validated.error);

    const fetched = await deps.catalog.searchCatalog(validated.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseSearchResults(fetched.value, validated.value.query, validated.value.types);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const trackCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(args.positional[0], "track", "Usage: spotify track <id|uri|url|query>");
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "track", deps);
    const fetched = await deps.catalog.getTrack(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseTrack(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      {
        type: "track",
        id: parsed.value.id,
        name: parsed.value.name,
        artist: parsed.value.artists.join(", "),
        album: parsed.value.album,
      },
    ]);
    deps.writeOutput(parsed.value);
  };

  const trackFindCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["title", "artist"]));
    rejectExtraPositionals(args.positional, 0);
    const deps = getDeps();
    const validated = validateTrackFindInput({
      ...(args.flags.title !== undefined ? { title: args.flags.title } : {}),
      ...(args.flags.artist !== undefined ? { artist: args.flags.artist } : {}),
    });
    if (!validated.ok) throw catalogErrorToCli(validated.error);

    const searched = await deps.catalog.searchCatalog({
      query: validated.value.query,
      types: ["track"],
      limit: 10,
    });
    if (!searched.ok) throw catalogErrorToCli(searched.error);

    const parsedSearch = parseSearchResults(searched.value, validated.value.query, ["track"]);
    if (!parsedSearch.ok) throw catalogErrorToCli(parsedSearch.error);

    const topMatch = parsedSearch.value.tracks?.items[0];
    if (topMatch === undefined) {
      throw apiError(`No track found for title="${validated.value.title}" artist="${validated.value.artist}"`, {
        code: ErrorCode.NOT_FOUND,
      });
    }

    const fetched = await deps.catalog.getTrack(topMatch.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseTrack(fetched.value);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      {
        type: "track",
        id: parsed.value.id,
        name: parsed.value.name,
        artist: parsed.value.artists.join(", "),
        album: parsed.value.album,
      },
    ]);
    deps.writeOutput(parsed.value);
  };

  const albumCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(args.positional[0], "album", "Usage: spotify album <id|uri|url|query>");
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "album", deps);
    const fetched = await deps.catalog.getAlbum(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseAlbum(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      {
        type: "album",
        id: parsed.value.id,
        name: parsed.value.name,
        artist: parsed.value.artists.join(", "),
      },
    ]);
    deps.writeOutput(parsed.value);
  };

  const albumTracksCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "offset"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(
      args.positional[0],
      "album",
      "Usage: spotify album tracks <id|uri|url|query> [--limit N] [--offset N]",
    );
    if (!target.ok) throw catalogErrorToCli(target.error);

    const pagination = validateCatalogPagination(
      {
        ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
        ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) throw catalogErrorToCli(pagination.error);

    const resolved = await resolveCatalogTarget(target.value, "album", deps);
    const fetched = await deps.catalog.listAlbumTracks(resolved.id, pagination.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseAlbumTracks(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    if (resolved.searched !== undefined) {
      await rememberCacheSummaries(
        deps.createCacheSession,
        args.noCache === true,
        resolved.searched.map((entry) => entry.match),
      );
    }
    deps.writeOutput(parsed.value);
  };

  const artistCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(args.positional[0], "artist", "Usage: spotify artist <id|uri|url|query>");
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "artist", deps);
    const fetched = await deps.catalog.getArtist(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseArtist(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      { type: "artist", id: parsed.value.id, name: parsed.value.name },
    ]);
    deps.writeOutput(parsed.value);
  };

  const artistAlbumsCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["include-groups", "limit", "offset"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(
      args.positional[0],
      "artist",
      "Usage: spotify artist albums <id|uri|url|query> [--include-groups ...] [--limit N] [--offset N]",
    );
    if (!target.ok) throw catalogErrorToCli(target.error);

    const includeGroups = validateArtistAlbumGroups(args.flags["include-groups"]);
    if (!includeGroups.ok) throw catalogErrorToCli(includeGroups.error);

    const pagination = validateCatalogPagination(
      {
        ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
        ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) throw catalogErrorToCli(pagination.error);

    const resolved = await resolveCatalogTarget(target.value, "artist", deps);
    const fetched = await deps.catalog.listArtistAlbums(resolved.id, {
      ...pagination.value,
      ...(includeGroups.value !== undefined ? { includeGroups: includeGroups.value } : {}),
    });
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseArtistAlbums(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    if (resolved.searched !== undefined) {
      await rememberCacheSummaries(
        deps.createCacheSession,
        args.noCache === true,
        resolved.searched.map((entry) => entry.match),
      );
    }
    deps.writeOutput(parsed.value);
  };

  const showCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(args.positional[0], "show", "Usage: spotify show <id|uri|url|query>");
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "show", deps);
    const fetched = await deps.catalog.getShow(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseShow(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      { type: "show", id: parsed.value.id, name: parsed.value.name, publisher: parsed.value.publisher },
    ]);
    deps.writeOutput(parsed.value);
  };

  const showEpisodesCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "offset"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(
      args.positional[0],
      "show",
      "Usage: spotify show episodes <id|uri|url|query> [--limit N] [--offset N]",
    );
    if (!target.ok) throw catalogErrorToCli(target.error);

    const pagination = validateCatalogPagination(
      {
        ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
        ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) throw catalogErrorToCli(pagination.error);

    const resolved = await resolveCatalogTarget(target.value, "show", deps);
    const fetched = await deps.catalog.listShowEpisodes(resolved.id, pagination.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseShowEpisodes(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    if (resolved.searched !== undefined) {
      await rememberCacheSummaries(
        deps.createCacheSession,
        args.noCache === true,
        resolved.searched.map((entry) => entry.match),
      );
    }
    deps.writeOutput(parsed.value);
  };

  const episodeCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(args.positional[0], "episode", "Usage: spotify episode <id|uri|url|query>");
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "episode", deps);
    const fetched = await deps.catalog.getEpisode(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseEpisode(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      { type: "episode", id: parsed.value.id, name: parsed.value.name, show: parsed.value.show ?? "unknown" },
    ]);
    deps.writeOutput(parsed.value);
  };

  const audiobookCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(
      args.positional[0],
      "audiobook",
      "Usage: spotify audiobook <id|uri|url|query>",
    );
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "audiobook", deps);
    const fetched = await deps.catalog.getAudiobook(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseAudiobook(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      {
        type: "audiobook",
        id: parsed.value.id,
        name: parsed.value.name,
        authors: parsed.value.authors.length > 0 ? parsed.value.authors.join(", ") : "unknown",
      },
    ]);
    deps.writeOutput(parsed.value);
  };

  const audiobookChaptersCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "offset"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(
      args.positional[0],
      "audiobook",
      "Usage: spotify audiobook chapters <id|uri|url|query> [--limit N] [--offset N]",
    );
    if (!target.ok) throw catalogErrorToCli(target.error);

    const pagination = validateCatalogPagination(
      {
        ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
        ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      },
      CATALOG_MAX_PAGE_LIMIT,
    );
    if (!pagination.ok) throw catalogErrorToCli(pagination.error);

    const resolved = await resolveCatalogTarget(target.value, "audiobook", deps);
    const fetched = await deps.catalog.listAudiobookChapters(resolved.id, pagination.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseAudiobookChapters(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    if (resolved.searched !== undefined) {
      await rememberCacheSummaries(
        deps.createCacheSession,
        args.noCache === true,
        resolved.searched.map((entry) => entry.match),
      );
    }
    deps.writeOutput(parsed.value);
  };

  const makeSavedHandler = (
    fetchFn: (
      deps: CatalogCommandDeps,
      pagination: { readonly limit?: number; readonly offset?: number },
    ) => ReturnType<RealSpotifyCatalog["listSavedTracks"]>,
    parseFn: (
      raw: unknown,
    ) => { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: CatalogError },
  ): CommandHandler => {
    return async (args) => {
      rejectUnsupportedFlags(args.flags, new Set(["limit", "offset"]));
      rejectExtraPositionals(args.positional, 0);
      const deps = getDeps();
      const pagination = validateCatalogPagination(
        {
          ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
          ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
        },
        CATALOG_MAX_PAGE_LIMIT,
      );
      if (!pagination.ok) throw catalogErrorToCli(pagination.error);

      const fetched = await fetchFn(deps, pagination.value);
      if (!fetched.ok) throw catalogErrorToCli(fetched.error);

      const parsed = parseFn(fetched.value);
      if (!parsed.ok) throw catalogErrorToCli(parsed.error);
      deps.writeOutput(parsed.value);
    };
  };

  const savedTracksCommand = makeSavedHandler((deps, p) => deps.catalog.listSavedTracks(p), parseSavedTracks);
  const savedAlbumsCommand = makeSavedHandler((deps, p) => deps.catalog.listSavedAlbums(p), parseSavedAlbums);
  const savedShowsCommand = makeSavedHandler((deps, p) => deps.catalog.listSavedShows(p), parseSavedShows);
  const savedEpisodesCommand = makeSavedHandler((deps, p) => deps.catalog.listSavedEpisodes(p), parseSavedEpisodes);
  const savedAudiobooksCommand = makeSavedHandler(
    (deps, p) => deps.catalog.listSavedAudiobooks(p),
    parseSavedAudiobooks,
  );

  const followingCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "after"]));
    rejectExtraPositionals(args.positional, 0);
    const deps = getDeps();
    const pagination = validateFollowingPagination({
      ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
      ...(args.flags.after !== undefined ? { after: args.flags.after } : {}),
    });
    if (!pagination.ok) throw catalogErrorToCli(pagination.error);

    const fetched = await deps.catalog.listFollowedArtists(pagination.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseFollowedArtists(fetched.value);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const makeLibraryMutationHandler = (
    entityType: CatalogEntityType,
    action: "save" | "remove" | "follow" | "unfollow",
    status: LibraryMutationStatus,
  ): CommandHandler => {
    const usage = `Usage: spotify ${entityType} ${action} [<item>...] [--uris-file <path>] [-]`;
    return async (args) => {
      rejectUnsupportedFlags(args.flags, new Set(["uris-file"]));
      const deps = getDeps();
      const rawItems = expandBatchInputs(args.positional, args.flags["uris-file"], deps);
      const validated = validateLibraryInputs(rawItems, entityType, usage);
      if (!validated.ok) throw catalogErrorToCli(validated.error);

      const resolvedItems: ResolvedLibraryItem[] = [];
      const searched: ResolvedMatch[] = [];
      for (const input of validated.value) {
        switch (input.kind) {
          case "id":
            resolvedItems.push({ type: entityType, id: input.id, uri: input.uri });
            break;
          case "query": {
            const found = await deps.catalog.searchTopCatalogItem(input.query, entityType);
            if (!found.ok) throw catalogErrorToCli(found.error);
            if (found.value === undefined) {
              throw apiError(`No ${entityType} found matching "${input.query}"`, { code: ErrorCode.NOT_FOUND });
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
        const step = isPut ? await deps.catalog.saveLibraryItems(chunk) : await deps.catalog.removeLibraryItems(chunk);
        if (!step.ok) throw catalogErrorToCli(step.error);
      }

      const enriched = await enrichLibraryItems(deduped, deps, args.noCache === true);
      deps.writeOutput({
        status,
        uris,
        ids,
        ...(enriched !== undefined ? { items: enriched } : {}),
        ...(searched.length > 0 ? { searched } : {}),
      });
    };
  };

  const saveTracksCommand = makeLibraryMutationHandler("track", "save", "saved");
  const removeTracksCommand = makeLibraryMutationHandler("track", "remove", "removed");
  const saveAlbumsCommand = makeLibraryMutationHandler("album", "save", "saved");
  const removeAlbumsCommand = makeLibraryMutationHandler("album", "remove", "removed");
  const saveShowsCommand = makeLibraryMutationHandler("show", "save", "saved");
  const removeShowsCommand = makeLibraryMutationHandler("show", "remove", "removed");
  const saveEpisodesCommand = makeLibraryMutationHandler("episode", "save", "saved");
  const removeEpisodesCommand = makeLibraryMutationHandler("episode", "remove", "removed");
  const saveAudiobooksCommand = makeLibraryMutationHandler("audiobook", "save", "saved");
  const removeAudiobooksCommand = makeLibraryMutationHandler("audiobook", "remove", "removed");
  const followCommand = makeLibraryMutationHandler("artist", "follow", "followed");
  const unfollowCommand = makeLibraryMutationHandler("artist", "unfollow", "unfollowed");

  const meCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 0);
    const deps = getDeps();
    const fetched = await deps.catalog.getCurrentUser();
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseUserProfile(fetched.value);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const topCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["time-range", "limit", "offset"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const validated = validateTopInput({
      ...(args.positional[0] !== undefined ? { type: args.positional[0] } : {}),
      ...(args.flags["time-range"] !== undefined ? { timeRange: args.flags["time-range"] } : {}),
      ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
      ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
    });
    if (!validated.ok) throw catalogErrorToCli(validated.error);

    const fetched = await deps.catalog.getTopItems(validated.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseTopItems(fetched.value, validated.value.type);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const audioFeaturesCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const target = validateCatalogTarget(
      args.positional[0],
      "track",
      "Usage: spotify track features <id|uri|url|query>",
    );
    if (!target.ok) throw catalogErrorToCli(target.error);

    const resolved = await resolveCatalogTarget(target.value, "track", deps);
    const fetched = await deps.catalog.getAudioFeatures(resolved.id);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseAudioFeatures(fetched.value, resolved.searched);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    if (resolved.searched !== undefined) {
      await rememberCacheSummaries(
        deps.createCacheSession,
        args.noCache === true,
        resolved.searched.map((entry) => entry.match),
      );
    }
    deps.writeOutput(parsed.value);
  };

  const recommendationsCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["seed-tracks", "seed-artists", "seed-genres", "limit"]));
    rejectExtraPositionals(args.positional, 0);
    const deps = getDeps();
    const validated = validateRecommendationsInput({
      ...(args.flags["seed-tracks"] !== undefined ? { seedTracks: args.flags["seed-tracks"] } : {}),
      ...(args.flags["seed-artists"] !== undefined ? { seedArtists: args.flags["seed-artists"] } : {}),
      ...(args.flags["seed-genres"] !== undefined ? { seedGenres: args.flags["seed-genres"] } : {}),
      ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
    });
    if (!validated.ok) throw catalogErrorToCli(validated.error);

    const fetched = await deps.catalog.getRecommendations(validated.value);
    if (!fetched.ok) throw catalogErrorToCli(fetched.error);

    const parsed = parseRecommendations(fetched.value);
    if (!parsed.ok) throw catalogErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  return {
    searchCommand,
    trackCommand,
    trackFindCommand,
    savedTracksCommand,
    saveTracksCommand,
    removeTracksCommand,
    audioFeaturesCommand,
    recommendationsCommand,
    albumCommand,
    albumTracksCommand,
    savedAlbumsCommand,
    saveAlbumsCommand,
    removeAlbumsCommand,
    artistCommand,
    artistAlbumsCommand,
    followingCommand,
    followCommand,
    unfollowCommand,
    showCommand,
    showEpisodesCommand,
    savedShowsCommand,
    saveShowsCommand,
    removeShowsCommand,
    episodeCommand,
    savedEpisodesCommand,
    saveEpisodesCommand,
    removeEpisodesCommand,
    audiobookCommand,
    audiobookChaptersCommand,
    savedAudiobooksCommand,
    saveAudiobooksCommand,
    removeAudiobooksCommand,
    meCommand,
    topCommand,
  };
}

const defaultHandlers = createCatalogCommands();

/** Production CLI handler for `spotify search`. */
export const searchCommand: CommandHandler = defaultHandlers.searchCommand;
/** Production CLI handler for `spotify track`. */
export const trackCommand: CommandHandler = defaultHandlers.trackCommand;
/** Production CLI handler for `spotify track find`. */
export const trackFindCommand: CommandHandler = defaultHandlers.trackFindCommand;
/** Production CLI handler for `spotify track saved`. */
export const savedTracksCommand: CommandHandler = defaultHandlers.savedTracksCommand;
/** Production CLI handler for `spotify track save`. */
export const saveTracksCommand: CommandHandler = defaultHandlers.saveTracksCommand;
/** Production CLI handler for `spotify track remove`. */
export const removeTracksCommand: CommandHandler = defaultHandlers.removeTracksCommand;
/** Production CLI handler for `spotify track features`. */
export const audioFeaturesCommand: CommandHandler = defaultHandlers.audioFeaturesCommand;
/** Production CLI handler for `spotify track recommendations`. */
export const recommendationsCommand: CommandHandler = defaultHandlers.recommendationsCommand;
/** Production CLI handler for `spotify album`. */
export const albumCommand: CommandHandler = defaultHandlers.albumCommand;
/** Production CLI handler for `spotify album tracks`. */
export const albumTracksCommand: CommandHandler = defaultHandlers.albumTracksCommand;
/** Production CLI handler for `spotify album saved`. */
export const savedAlbumsCommand: CommandHandler = defaultHandlers.savedAlbumsCommand;
/** Production CLI handler for `spotify album save`. */
export const saveAlbumsCommand: CommandHandler = defaultHandlers.saveAlbumsCommand;
/** Production CLI handler for `spotify album remove`. */
export const removeAlbumsCommand: CommandHandler = defaultHandlers.removeAlbumsCommand;
/** Production CLI handler for `spotify artist`. */
export const artistCommand: CommandHandler = defaultHandlers.artistCommand;
/** Production CLI handler for `spotify artist albums`. */
export const artistAlbumsCommand: CommandHandler = defaultHandlers.artistAlbumsCommand;
/** Production CLI handler for `spotify artist following` and `spotify following`. */
export const followingCommand: CommandHandler = defaultHandlers.followingCommand;
/** Production CLI handler for `spotify artist follow` and `spotify follow`. */
export const followCommand: CommandHandler = defaultHandlers.followCommand;
/** Production CLI handler for `spotify artist unfollow` and `spotify unfollow`. */
export const unfollowCommand: CommandHandler = defaultHandlers.unfollowCommand;
/** Production CLI handler for `spotify show`. */
export const showCommand: CommandHandler = defaultHandlers.showCommand;
/** Production CLI handler for `spotify show episodes`. */
export const showEpisodesCommand: CommandHandler = defaultHandlers.showEpisodesCommand;
/** Production CLI handler for `spotify show saved`. */
export const savedShowsCommand: CommandHandler = defaultHandlers.savedShowsCommand;
/** Production CLI handler for `spotify show save`. */
export const saveShowsCommand: CommandHandler = defaultHandlers.saveShowsCommand;
/** Production CLI handler for `spotify show remove`. */
export const removeShowsCommand: CommandHandler = defaultHandlers.removeShowsCommand;
/** Production CLI handler for `spotify episode`. */
export const episodeCommand: CommandHandler = defaultHandlers.episodeCommand;
/** Production CLI handler for `spotify episode saved`. */
export const savedEpisodesCommand: CommandHandler = defaultHandlers.savedEpisodesCommand;
/** Production CLI handler for `spotify episode save`. */
export const saveEpisodesCommand: CommandHandler = defaultHandlers.saveEpisodesCommand;
/** Production CLI handler for `spotify episode remove`. */
export const removeEpisodesCommand: CommandHandler = defaultHandlers.removeEpisodesCommand;
/** Production CLI handler for `spotify audiobook`. */
export const audiobookCommand: CommandHandler = defaultHandlers.audiobookCommand;
/** Production CLI handler for `spotify audiobook chapters`. */
export const audiobookChaptersCommand: CommandHandler = defaultHandlers.audiobookChaptersCommand;
/** Production CLI handler for `spotify audiobook saved`. */
export const savedAudiobooksCommand: CommandHandler = defaultHandlers.savedAudiobooksCommand;
/** Production CLI handler for `spotify audiobook save`. */
export const saveAudiobooksCommand: CommandHandler = defaultHandlers.saveAudiobooksCommand;
/** Production CLI handler for `spotify audiobook remove`. */
export const removeAudiobooksCommand: CommandHandler = defaultHandlers.removeAudiobooksCommand;
/** Production CLI handler for `spotify user me` and `spotify me`. */
export const meCommand: CommandHandler = defaultHandlers.meCommand;
/** Production CLI handler for `spotify user top` and `spotify top`. */
export const topCommand: CommandHandler = defaultHandlers.topCommand;
