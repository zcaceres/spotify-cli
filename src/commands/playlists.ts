/**
 * CLI command handlers for playlist operations (`playlist`, `playlist list`, `playlist items`, `playlist add`,
 * `playlist replace`, `playlist remove`, `playlist create`, `playlist update`).
 *
 * Delegates all domain rules to `src/playlists/` verbs and wires the real Spotify Web API playlists adapter at the edge.
 *
 * @module
 */

import { readFileSync } from "node:fs";
import { apiError, argsError, ErrorCode, networkError, type SpotifyCliError } from "../errors.js";
import {
  type CreateCacheSession,
  createRealCacheSessionFactory,
  rememberCacheSummaries,
} from "../integrations/local-store/real-cache.ts";
import { createRealSpotifyPlaylists, type RealSpotifyPlaylists } from "../integrations/spotify-api/real-playlists.ts";
import { output as defaultOutput } from "../output.js";
import type {
  PlaylistError,
  PlaylistItem,
  ResolvedPlaylistItem,
  ValidatedPlaylistItemInput,
} from "../playlists/nouns.ts";
import {
  chunkPlaylistUris,
  dedupeResolvedPlaylistItems,
  parseBatchLines,
  parsePlaylist,
  parsePlaylistItems,
  parsePlaylistList,
  parseRemoveIndices,
  selectItemsToRemove,
  validateCreatePlaylist,
  validateInsertPosition,
  validatePlaylistItemInputs,
  validatePlaylistItemType,
  validatePlaylistPagination,
  validatePlaylistTarget,
  validateUpdatePlaylist,
} from "../playlists/verbs.ts";
import type { ItemSummary, ResolvedMatch } from "../shared/entity.ts";
import type { CommandHandler } from "./index.js";

/** Injectable runtime dependencies for {@link createPlaylistCommands}. */
export interface PlaylistCommandDeps {
  /** Spotify Web API playlists port implementation. */
  readonly playlists: RealSpotifyPlaylists;
  /** UTF-8 file reader for `--uris-file` (defaults to `fs.readFileSync`). */
  readonly readFile: (path: string) => string;
  /** Stdin reader for `-` batch input (defaults to reading fd 0). */
  readonly readStdin: () => string;
  /** Structured CLI output sink (defaults to {@link defaultOutput}). */
  readonly writeOutput: (data: unknown) => void;
  /** Per-command Metadata Cache session factory (defaults to real `~/.spotify-cli/cache.json`). */
  readonly createCacheSession: CreateCacheSession;
}

/** Set of playlist CLI command handlers produced by {@link createPlaylistCommands}. */
export interface PlaylistCommands {
  /** Handles `spotify playlist <id|uri|url|query>`. */
  readonly playlistCommand: CommandHandler;
  /** Handles `spotify playlist list [--limit N] [--offset N]`. */
  readonly playlistsCommand: CommandHandler;
  /** Handles `spotify playlist items <id|uri|url|query> [--limit N] [--offset N]`. */
  readonly playlistItemsCommand: CommandHandler;
  /** Handles `spotify playlist add <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--position N]`. */
  readonly playlistAddCommand: CommandHandler;
  /** Handles `spotify playlist replace <id|uri|url> ([<uri>...] [--uris-file <path>] [-] [--type track|episode] | --clear)`. */
  readonly playlistReplaceCommand: CommandHandler;
  /** Handles `spotify playlist remove <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--match text] [--index n]`. */
  readonly playlistRemoveCommand: CommandHandler;
  /** Handles `spotify playlist create <name> [--description text] [--public|--private] [--collaborative]`. */
  readonly playlistCreateCommand: CommandHandler;
  /** Handles `spotify playlist update <id|uri|url> [--name text] [--description text] [--public|--private] [--collaborative|--no-collaborative]`. */
  readonly playlistUpdateCommand: CommandHandler;
}

const ADD_USAGE =
  "Usage: spotify playlist add <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--position <n>]";
const REPLACE_USAGE =
  "Usage: spotify playlist replace <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] | --clear";
const REMOVE_USAGE =
  "Usage: spotify playlist remove <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--match <text>] [--index <n>]";

function playlistErrorToCli(error: PlaylistError): SpotifyCliError {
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

function parseBooleanFlag(name: string, raw: string | undefined): boolean {
  if (raw === undefined || raw === "false") return false;
  if (raw === "" || raw === "true") return true;
  throw argsError(`Invalid value for --${name}: ${raw}`, ErrorCode.INVALID_ARGUMENT);
}

function defaultDeps(): PlaylistCommandDeps {
  return {
    playlists: createRealSpotifyPlaylists(),
    readFile: (path) => readFileSync(path, "utf8"),
    readStdin: () => readFileSync(0, "utf8"),
    writeOutput: defaultOutput,
    createCacheSession: createRealCacheSessionFactory(),
  };
}

function expandBatchInputs(
  positionals: readonly string[],
  urisFile: string | undefined,
  deps: PlaylistCommandDeps,
): readonly string[] {
  const out: string[] = [];
  let stdinConsumed = false;

  for (const token of positionals) {
    if (token === "-") {
      if (!stdinConsumed) {
        let content: string;
        try {
          content = deps.readStdin();
        } catch {
          throw argsError("Cannot read stdin (-)", ErrorCode.INVALID_ARGUMENT);
        }
        out.push(...parseBatchLines(content));
        stdinConsumed = true;
      }
      continue;
    }
    out.push(token);
  }

  if (urisFile !== undefined) {
    let content: string;
    try {
      content = deps.readFile(urisFile);
    } catch {
      throw argsError(`Cannot read --uris-file: ${urisFile}`, ErrorCode.INVALID_ARGUMENT);
    }
    out.push(...parseBatchLines(content));
  }

  return out;
}

async function resolveReadPlaylist(
  rawTarget: string | undefined,
  usageOverride: string | undefined,
  deps: PlaylistCommandDeps,
): Promise<{ readonly id: string; readonly searched?: readonly ResolvedMatch[] }> {
  const validated = validatePlaylistTarget(rawTarget, "read", usageOverride);
  if (!validated.ok) throw playlistErrorToCli(validated.error);

  const target = validated.value;
  switch (target.kind) {
    case "id":
      return { id: target.id };
    case "query": {
      const found = await deps.playlists.searchTopPlaylist(target.query);
      if (!found.ok) throw playlistErrorToCli(found.error);
      if (found.value === undefined) {
        throw apiError(`No playlist found matching "${target.query}"`, { code: ErrorCode.NOT_FOUND });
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

async function resolveValidatedItems(
  inputs: readonly ValidatedPlaylistItemInput[],
  deps: PlaylistCommandDeps,
): Promise<{ readonly items: readonly ResolvedPlaylistItem[]; readonly searched: readonly ResolvedMatch[] }> {
  const items: ResolvedPlaylistItem[] = [];
  const searched: ResolvedMatch[] = [];

  for (const input of inputs) {
    switch (input.kind) {
      case "uri":
        items.push({ type: input.type, id: input.id, uri: input.uri });
        break;
      case "query": {
        const found = await deps.playlists.searchTopPlaylistItem(input.query, input.type);
        if (!found.ok) throw playlistErrorToCli(found.error);
        if (found.value === undefined) {
          throw apiError(`No ${input.type} found matching "${input.query}"`, { code: ErrorCode.NOT_FOUND });
        }
        items.push({
          type: input.type,
          id: found.value.id,
          uri: `spotify:${input.type}:${found.value.id}`,
          summary: found.value,
        });
        searched.push({ query: input.query, match: found.value });
        break;
      }
      default:
        return input satisfies never;
    }
  }

  return { items, searched };
}

async function enrichResolvedItems(
  items: readonly ResolvedPlaylistItem[],
  deps: PlaylistCommandDeps,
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
      const looked = await deps.playlists.lookupPlaylistItemSummary(item.type, item.id);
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

async function fetchAllPlaylistItems(playlistId: string, deps: PlaylistCommandDeps): Promise<readonly PlaylistItem[]> {
  const all: PlaylistItem[] = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const fetched = await deps.playlists.listPlaylistItems(playlistId, { limit, offset });
    if (!fetched.ok) throw playlistErrorToCli(fetched.error);
    const parsed = parsePlaylistItems(fetched.value);
    if (!parsed.ok) throw playlistErrorToCli(parsed.error);
    all.push(...parsed.value.items);
    offset += limit;
    if (offset >= parsed.value.total || parsed.value.items.length === 0) break;
  }
  return all;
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

/**
 * Create all playlist CLI command handlers wired to the given {@link PlaylistCommandDeps}.
 *
 * @param overrides - Optional partial dependency overrides (primarily for unit testing).
 * @returns Complete {@link PlaylistCommands} handler bundle.
 */
export function createPlaylistCommands(overrides?: Partial<PlaylistCommandDeps>): PlaylistCommands {
  const getDeps = (): PlaylistCommandDeps => ({ ...defaultDeps(), ...overrides });

  const playlistCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set());
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const resolved = await resolveReadPlaylist(args.positional[0], undefined, deps);
    const fetched = await deps.playlists.getPlaylist(resolved.id);
    if (!fetched.ok) throw playlistErrorToCli(fetched.error);
    const parsed = parsePlaylist(fetched.value, resolved.searched);
    if (!parsed.ok) throw playlistErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      { type: "playlist", id: parsed.value.id, name: parsed.value.name, owner: parsed.value.owner },
    ]);
    deps.writeOutput(parsed.value);
  };

  const playlistsCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "offset"]));
    rejectExtraPositionals(args.positional, 0);
    const deps = getDeps();
    const pagination = validatePlaylistPagination(
      {
        ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
        ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      },
      50,
    );
    if (!pagination.ok) throw playlistErrorToCli(pagination.error);
    const fetched = await deps.playlists.listUserPlaylists(pagination.value);
    if (!fetched.ok) throw playlistErrorToCli(fetched.error);
    const parsed = parsePlaylistList(fetched.value);
    if (!parsed.ok) throw playlistErrorToCli(parsed.error);
    deps.writeOutput(parsed.value);
  };

  const playlistItemsCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["limit", "offset"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const pagination = validatePlaylistPagination(
      {
        ...(args.flags.limit !== undefined ? { limit: args.flags.limit } : {}),
        ...(args.flags.offset !== undefined ? { offset: args.flags.offset } : {}),
      },
      100,
    );
    if (!pagination.ok) throw playlistErrorToCli(pagination.error);
    const resolved = await resolveReadPlaylist(
      args.positional[0],
      "Usage: spotify playlist items <id|uri|url|query>",
      deps,
    );
    const fetched = await deps.playlists.listPlaylistItems(resolved.id, pagination.value);
    if (!fetched.ok) throw playlistErrorToCli(fetched.error);
    const parsed = parsePlaylistItems(fetched.value, resolved.searched);
    if (!parsed.ok) throw playlistErrorToCli(parsed.error);
    if (resolved.searched !== undefined) {
      await rememberCacheSummaries(
        deps.createCacheSession,
        args.noCache === true,
        resolved.searched.map((entry) => entry.match),
      );
    }
    deps.writeOutput(parsed.value);
  };

  const playlistAddCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["uris-file", "type", "position"]));
    const deps = getDeps();
    const target = validatePlaylistTarget(args.positional[0], "write", ADD_USAGE);
    if (!target.ok) throw playlistErrorToCli(target.error);
    if (target.value.kind !== "id") throw argsError(ADD_USAGE, ErrorCode.INVALID_ARGUMENT);

    const itemType = validatePlaylistItemType(args.flags.type);
    if (!itemType.ok) throw playlistErrorToCli(itemType.error);

    const position = validateInsertPosition(args.flags.position);
    if (!position.ok) throw playlistErrorToCli(position.error);

    const rawItems = expandBatchInputs(args.positional.slice(1), args.flags["uris-file"], deps);
    if (rawItems.length === 0) throw argsError(ADD_USAGE, ErrorCode.INVALID_ARGUMENT);

    const validatedItems = validatePlaylistItemInputs(rawItems, itemType.value);
    if (!validatedItems.ok) throw playlistErrorToCli(validatedItems.error);

    const resolved = await resolveValidatedItems(validatedItems.value, deps);
    const uris = resolved.items.map((item) => item.uri);
    const chunks = chunkPlaylistUris(uris);
    let snapshotId = "";
    let nextPos = position.value;
    for (const chunk of chunks) {
      const added = await deps.playlists.addPlaylistItems(target.value.id, chunk, nextPos);
      if (!added.ok) throw playlistErrorToCli(added.error);
      snapshotId = added.value.snapshot_id;
      if (nextPos !== undefined) nextPos += chunk.length;
    }

    const enriched = await enrichResolvedItems(resolved.items, deps, args.noCache === true);
    deps.writeOutput({
      status: "added",
      snapshot_id: snapshotId,
      uris,
      ...(enriched !== undefined ? { items: enriched } : {}),
      ...(resolved.searched.length > 0 ? { searched: resolved.searched } : {}),
    });
  };

  const playlistReplaceCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["uris-file", "type", "clear"]));
    const deps = getDeps();
    const target = validatePlaylistTarget(args.positional[0], "write", REPLACE_USAGE);
    if (!target.ok) throw playlistErrorToCli(target.error);
    if (target.value.kind !== "id") throw argsError(REPLACE_USAGE, ErrorCode.INVALID_ARGUMENT);

    const wantsClear = parseBooleanFlag("clear", args.flags.clear);
    const hasInputSources = args.positional.slice(1).length > 0 || args.flags["uris-file"] !== undefined;
    if (wantsClear && hasInputSources) {
      throw argsError("Cannot combine --clear with item inputs", ErrorCode.INVALID_ARGUMENT);
    }

    if (wantsClear) {
      const cleared = await deps.playlists.replacePlaylistItems(target.value.id, []);
      if (!cleared.ok) throw playlistErrorToCli(cleared.error);
      deps.writeOutput({ status: "cleared", snapshot_id: cleared.value.snapshot_id });
      return;
    }

    const itemType = validatePlaylistItemType(args.flags.type);
    if (!itemType.ok) throw playlistErrorToCli(itemType.error);

    const rawItems = expandBatchInputs(args.positional.slice(1), args.flags["uris-file"], deps);
    if (rawItems.length === 0) throw argsError(REPLACE_USAGE, ErrorCode.INVALID_ARGUMENT);

    const validatedItems = validatePlaylistItemInputs(rawItems, itemType.value);
    if (!validatedItems.ok) throw playlistErrorToCli(validatedItems.error);

    const resolved = await resolveValidatedItems(validatedItems.value, deps);
    const uris = resolved.items.map((item) => item.uri);
    const chunks = chunkPlaylistUris(uris);
    let snapshotId = "";
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk === undefined) continue;
      const step =
        i === 0
          ? await deps.playlists.replacePlaylistItems(target.value.id, chunk)
          : await deps.playlists.addPlaylistItems(target.value.id, chunk);
      if (!step.ok) throw playlistErrorToCli(step.error);
      snapshotId = step.value.snapshot_id;
    }

    const enriched = await enrichResolvedItems(resolved.items, deps, args.noCache === true);
    deps.writeOutput({
      status: "replaced",
      snapshot_id: snapshotId,
      uris,
      ...(enriched !== undefined ? { items: enriched } : {}),
      ...(resolved.searched.length > 0 ? { searched: resolved.searched } : {}),
    });
  };

  const playlistRemoveCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["uris-file", "type", "match", "index"]));
    const deps = getDeps();
    const target = validatePlaylistTarget(args.positional[0], "write", REMOVE_USAGE);
    if (!target.ok) throw playlistErrorToCli(target.error);
    if (target.value.kind !== "id") throw argsError(REMOVE_USAGE, ErrorCode.INVALID_ARGUMENT);

    const itemType = validatePlaylistItemType(args.flags.type);
    if (!itemType.ok) throw playlistErrorToCli(itemType.error);

    const matchValues = args.multiFlags.match ?? (args.flags.match !== undefined ? [args.flags.match] : []);
    for (const m of matchValues) {
      if (m.trim() === "") {
        throw argsError("--match cannot be empty", ErrorCode.INVALID_ARGUMENT);
      }
    }

    const indexValues = args.multiFlags.index ?? (args.flags.index !== undefined ? [args.flags.index] : []);
    const parsedIndices = parseRemoveIndices(indexValues);
    if (!parsedIndices.ok) throw playlistErrorToCli(parsedIndices.error);

    const rawItems = expandBatchInputs(args.positional.slice(1), args.flags["uris-file"], deps);
    if (rawItems.length === 0 && matchValues.length === 0 && parsedIndices.value.length === 0) {
      throw argsError(REMOVE_USAGE, ErrorCode.INVALID_ARGUMENT);
    }

    const collected: ResolvedPlaylistItem[] = [];
    const searched: ResolvedMatch[] = [];

    if (rawItems.length > 0) {
      const validatedItems = validatePlaylistItemInputs(rawItems, itemType.value);
      if (!validatedItems.ok) throw playlistErrorToCli(validatedItems.error);
      const resolved = await resolveValidatedItems(validatedItems.value, deps);
      collected.push(...resolved.items);
      searched.push(...resolved.searched);
    }

    if (matchValues.length > 0 || parsedIndices.value.length > 0) {
      const allItems = await fetchAllPlaylistItems(target.value.id, deps);
      const selected = selectItemsToRemove(allItems, matchValues, parsedIndices.value);
      if (!selected.ok) throw playlistErrorToCli(selected.error);
      collected.push(...selected.value);
    }

    const deduped = dedupeResolvedPlaylistItems(collected);
    const uris = deduped.map((item) => item.uri);
    const chunks = chunkPlaylistUris(uris);
    let snapshotId = "";
    for (const chunk of chunks) {
      const removed = await deps.playlists.removePlaylistItems(target.value.id, chunk);
      if (!removed.ok) throw playlistErrorToCli(removed.error);
      snapshotId = removed.value.snapshot_id;
    }

    const enriched = await enrichResolvedItems(deduped, deps, args.noCache === true);
    deps.writeOutput({
      status: "removed",
      snapshot_id: snapshotId,
      uris,
      ...(enriched !== undefined ? { items: enriched } : {}),
      ...(searched.length > 0 ? { searched } : {}),
    });
  };

  const playlistCreateCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(args.flags, new Set(["description", "public", "private", "collaborative"]));
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const validated = validateCreatePlaylist({
      ...(args.positional[0] !== undefined ? { name: args.positional[0] } : {}),
      ...(args.flags.description !== undefined ? { description: args.flags.description } : {}),
      ...(parseBooleanFlag("public", args.flags.public) ? { public: true } : {}),
      ...(parseBooleanFlag("private", args.flags.private) ? { private: true } : {}),
      ...(parseBooleanFlag("collaborative", args.flags.collaborative) ? { collaborative: true } : {}),
    });
    if (!validated.ok) throw playlistErrorToCli(validated.error);

    const created = await deps.playlists.createPlaylist(validated.value);
    if (!created.ok) throw playlistErrorToCli(created.error);
    const parsed = parsePlaylist(created.value);
    if (!parsed.ok) throw playlistErrorToCli(parsed.error);
    await rememberCacheSummaries(deps.createCacheSession, args.noCache === true, [
      { type: "playlist", id: parsed.value.id, name: parsed.value.name, owner: parsed.value.owner },
    ]);
    deps.writeOutput(parsed.value);
  };

  const playlistUpdateCommand: CommandHandler = async (args) => {
    rejectUnsupportedFlags(
      args.flags,
      new Set(["name", "description", "public", "private", "collaborative", "no-collaborative"]),
    );
    rejectExtraPositionals(args.positional, 1);
    const deps = getDeps();
    const validated = validateUpdatePlaylist({
      ...(args.positional[0] !== undefined ? { target: args.positional[0] } : {}),
      ...(args.flags.name !== undefined ? { name: args.flags.name } : {}),
      ...(args.flags.description !== undefined ? { description: args.flags.description } : {}),
      ...(parseBooleanFlag("public", args.flags.public) ? { public: true } : {}),
      ...(parseBooleanFlag("private", args.flags.private) ? { private: true } : {}),
      ...(parseBooleanFlag("collaborative", args.flags.collaborative) ? { collaborative: true } : {}),
      ...(parseBooleanFlag("no-collaborative", args.flags["no-collaborative"]) ? { noCollaborative: true } : {}),
    });
    if (!validated.ok) throw playlistErrorToCli(validated.error);

    const updated = await deps.playlists.updatePlaylist(validated.value);
    if (!updated.ok) throw playlistErrorToCli(updated.error);
    if (validated.value.name !== undefined) {
      const cache = deps.createCacheSession(args.noCache === true);
      await cache.updatePlaylistNameIfCached(validated.value.id, validated.value.name);
      await cache.flush();
    }
    deps.writeOutput(validated.value);
  };

  return {
    playlistCommand,
    playlistsCommand,
    playlistItemsCommand,
    playlistAddCommand,
    playlistReplaceCommand,
    playlistRemoveCommand,
    playlistCreateCommand,
    playlistUpdateCommand,
  };
}

const defaultHandlers = createPlaylistCommands();

/** Handles `spotify playlist <id|uri|url|query>`. */
export const playlistCommand: CommandHandler = defaultHandlers.playlistCommand;
/** Handles `spotify playlist list [--limit N] [--offset N]`. */
export const playlistsCommand: CommandHandler = defaultHandlers.playlistsCommand;
/** Handles `spotify playlist items <id|uri|url|query> [--limit N] [--offset N]`. */
export const playlistItemsCommand: CommandHandler = defaultHandlers.playlistItemsCommand;
/** Handles `spotify playlist add <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--position N]`. */
export const playlistAddCommand: CommandHandler = defaultHandlers.playlistAddCommand;
/** Handles `spotify playlist replace <id|uri|url> ([<uri>...] [--uris-file <path>] [-] [--type track|episode] | --clear)`. */
export const playlistReplaceCommand: CommandHandler = defaultHandlers.playlistReplaceCommand;
/** Handles `spotify playlist remove <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--match text] [--index n]`. */
export const playlistRemoveCommand: CommandHandler = defaultHandlers.playlistRemoveCommand;
/** Handles `spotify playlist create <name> [--description text] [--public|--private] [--collaborative]`. */
export const playlistCreateCommand: CommandHandler = defaultHandlers.playlistCreateCommand;
/** Handles `spotify playlist update <id|uri|url> [--name text] [--description text] [--public|--private] [--collaborative|--no-collaborative]`. */
export const playlistUpdateCommand: CommandHandler = defaultHandlers.playlistUpdateCommand;
