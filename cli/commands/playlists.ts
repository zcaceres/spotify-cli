import {
  formatPlaylist,
  formatPlaylistCreated,
  formatPlaylistError,
  formatPlaylistItems,
  formatPlaylistList,
  formatPlaylistMutation,
  formatPlaylistUpdated,
} from "../../src/playlists/format.ts";
import type {
  CreatePlaylistInput,
  PlaylistItem,
  PlaylistPaginationInput,
  ResolvedPlaylistItem,
  UpdatePlaylistInput,
  ValidatedPlaylistItemInput,
} from "../../src/playlists/nouns.ts";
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
} from "../../src/playlists/verbs.ts";
import type { ItemSummary, ResolvedMatch } from "../../src/shared/entity.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
import { createHarnessCacheSession, rememberSummaries } from "../cache-session.ts";
import type { Command } from "../command.ts";
import type { World } from "../world.ts";

function parsePaginationAndTargetArgs(
  args: readonly string[],
  allowTarget: boolean,
): Result<
  { readonly mode: OutputMode; readonly target?: string; readonly pagination: PlaylistPaginationInput },
  string
> {
  let mode: OutputMode = "json";
  let target: string | undefined;
  let limit: string | undefined;
  let offset: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;

    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    if (token === "--limit") {
      limit = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--limit=")) {
      limit = token.slice("--limit=".length);
      continue;
    }
    if (token === "--offset") {
      offset = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--offset=")) {
      offset = token.slice("--offset=".length);
      continue;
    }
    if (token.startsWith("-")) {
      return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
    }
    if (allowTarget && target === undefined) {
      target = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${token}`);
  }

  return ok({
    mode,
    ...(target !== undefined ? { target } : {}),
    pagination: {
      ...(limit !== undefined ? { limit } : {}),
      ...(offset !== undefined ? { offset } : {}),
    },
  });
}

async function resolveReadPlaylistTarget(
  rawTarget: string | undefined,
  world: World,
  usageOverride?: string,
): Promise<Result<{ readonly id: string; readonly searched?: readonly ResolvedMatch[] }, string>> {
  const validated = validatePlaylistTarget(rawTarget, "read", usageOverride);
  if (!validated.ok) return err(formatPlaylistError(validated.error));

  const target = validated.value;
  switch (target.kind) {
    case "id":
      return ok({ id: target.id });
    case "query": {
      const found = await world.spotifyApi.searchTopPlaylist(target.query);
      if (!found.ok) return err(formatPlaylistError(found.error));
      if (found.value === undefined) {
        return err(`[3/NOT_FOUND] No playlist found matching "${target.query}"`);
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

/** Domain command running `get playlist` (`GET /playlists/{id}?additional_types=track,episode`). */
export const playlistCmd: Command = {
  kind: "domain",
  usage: "playlist <id|uri|url|query> [--text[=true|false]]",
  summary: "inspect playlist details by URI, legacy URI, share URL, bare ID, or search query",
  run: async (args, world) => {
    const parsedArgs = parsePaginationAndTargetArgs(args, true);
    if (!parsedArgs.ok) return parsedArgs;
    if (parsedArgs.value.pagination.limit !== undefined || parsedArgs.value.pagination.offset !== undefined) {
      return err("[1/INVALID_ARGUMENT] playlist does not accept --limit or --offset");
    }

    const resolved = await resolveReadPlaylistTarget(parsedArgs.value.target, world);
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.getPlaylist(resolved.value.id);
    if (!fetched.ok) return err(formatPlaylistError(fetched.error));

    const parsed = parsePlaylist(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatPlaylistError(parsed.error));

    await rememberSummaries(world, [
      { type: "playlist", id: parsed.value.id, name: parsed.value.name, owner: parsed.value.owner },
    ]);

    return ok(formatPlaylist(parsed.value, parsedArgs.value.mode));
  },
};

/** Domain command running `list playlists` (`GET /me/playlists`). */
export const playlistListCmd: Command = {
  kind: "domain",
  usage: "playlist-list [--limit <1-50>] [--offset <n>] [--text[=true|false]]",
  summary: "list the current user's playlists with pagination",
  run: async (args, world) => {
    const parsedArgs = parsePaginationAndTargetArgs(args, false);
    if (!parsedArgs.ok) return parsedArgs;

    const pagination = validatePlaylistPagination(parsedArgs.value.pagination, 50);
    if (!pagination.ok) return err(formatPlaylistError(pagination.error));

    const fetched = await world.spotifyApi.listUserPlaylists(pagination.value);
    if (!fetched.ok) return err(formatPlaylistError(fetched.error));

    const parsed = parsePlaylistList(fetched.value);
    if (!parsed.ok) return err(formatPlaylistError(parsed.error));

    return ok(formatPlaylistList(parsed.value, parsedArgs.value.mode));
  },
};

/** Domain command running `list playlist items` (`GET /playlists/{id}/items?additional_types=track,episode`). */
export const playlistItemsCmd: Command = {
  kind: "domain",
  usage: "playlist-items <id|uri|url|query> [--limit <1-100>] [--offset <n>] [--text[=true|false]]",
  summary:
    "list items in a playlist with raw 1-based slot numbers across tracks, episodes, local, and unavailable slots",
  run: async (args, world) => {
    const parsedArgs = parsePaginationAndTargetArgs(args, true);
    if (!parsedArgs.ok) return parsedArgs;

    const pagination = validatePlaylistPagination(parsedArgs.value.pagination, 100);
    if (!pagination.ok) return err(formatPlaylistError(pagination.error));

    const resolved = await resolveReadPlaylistTarget(
      parsedArgs.value.target,
      world,
      "Usage: spotify playlist items <id|uri|url|query>",
    );
    if (!resolved.ok) return resolved;

    const fetched = await world.spotifyApi.listPlaylistItems(resolved.value.id, pagination.value);
    if (!fetched.ok) return err(formatPlaylistError(fetched.error));

    const parsed = parsePlaylistItems(fetched.value, resolved.value.searched);
    if (!parsed.ok) return err(formatPlaylistError(parsed.error));

    if (resolved.value.searched !== undefined) {
      await rememberSummaries(
        world,
        resolved.value.searched.map((entry) => entry.match),
      );
    }

    return ok(formatPlaylistItems(parsed.value, parsedArgs.value.mode));
  },
};

function parseCreateArgs(
  args: readonly string[],
): Result<{ readonly mode: OutputMode; readonly input: CreatePlaylistInput }, string> {
  let mode: OutputMode = "json";
  let name: string | undefined;
  let description: string | undefined;
  let isPublic = false;
  let isPrivate = false;
  let collaborative = false;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;

    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    if (token === "--description") {
      description = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--description=")) {
      description = token.slice("--description=".length);
      continue;
    }
    if (token === "--public") {
      isPublic = true;
      continue;
    }
    if (token === "--private") {
      isPrivate = true;
      continue;
    }
    if (token === "--collaborative") {
      collaborative = true;
      continue;
    }
    if (token.startsWith("-")) {
      return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
    }
    if (name === undefined) {
      name = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${token}`);
  }

  return ok({
    mode,
    input: {
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(isPublic ? { public: true } : {}),
      ...(isPrivate ? { private: true } : {}),
      ...(collaborative ? { collaborative: true } : {}),
    },
  });
}

function parseUpdateArgs(
  args: readonly string[],
): Result<{ readonly mode: OutputMode; readonly input: UpdatePlaylistInput }, string> {
  let mode: OutputMode = "json";
  let target: string | undefined;
  let name: string | undefined;
  let description: string | undefined;
  let isPublic = false;
  let isPrivate = false;
  let collaborative = false;
  let noCollaborative = false;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;

    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    if (token === "--name") {
      name = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--name=")) {
      name = token.slice("--name=".length);
      continue;
    }
    if (token === "--description") {
      description = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--description=")) {
      description = token.slice("--description=".length);
      continue;
    }
    if (token === "--public") {
      isPublic = true;
      continue;
    }
    if (token === "--private") {
      isPrivate = true;
      continue;
    }
    if (token === "--collaborative") {
      collaborative = true;
      continue;
    }
    if (token === "--no-collaborative") {
      noCollaborative = true;
      continue;
    }
    if (token.startsWith("-")) {
      return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
    }
    if (target === undefined) {
      target = token;
      continue;
    }
    return err(`[1/INVALID_ARGUMENT] Unexpected argument: ${token}`);
  }

  return ok({
    mode,
    input: {
      ...(target !== undefined ? { target } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(isPublic ? { public: true } : {}),
      ...(isPrivate ? { private: true } : {}),
      ...(collaborative ? { collaborative: true } : {}),
      ...(noCollaborative ? { noCollaborative: true } : {}),
    },
  });
}

/** Domain command running `create playlist` (`POST /me/playlists`). */
export const playlistCreateCmd: Command = {
  kind: "domain",
  usage: "playlist-create <name> [--description <text>] [--public|--private] [--collaborative] [--text[=true|false]]",
  summary: "create a new playlist for the current user",
  run: async (args, world) => {
    const parsedArgs = parseCreateArgs(args);
    if (!parsedArgs.ok) return parsedArgs;

    const validated = validateCreatePlaylist(parsedArgs.value.input);
    if (!validated.ok) return err(formatPlaylistError(validated.error));

    const created = await world.spotifyApi.createPlaylist(validated.value);
    if (!created.ok) return err(formatPlaylistError(created.error));

    const parsed = parsePlaylist(created.value);
    if (!parsed.ok) return err(formatPlaylistError(parsed.error));

    await rememberSummaries(world, [
      { type: "playlist", id: parsed.value.id, name: parsed.value.name, owner: parsed.value.owner },
    ]);

    return ok(formatPlaylistCreated(parsed.value, parsedArgs.value.mode));
  },
};

/** Domain command running `update playlist` (`PUT /playlists/{id}`). */
export const playlistUpdateCmd: Command = {
  kind: "domain",
  usage:
    "playlist-update <id|uri|url> [--name <text>] [--description <text>] [--public|--private] [--collaborative|--no-collaborative] [--text[=true|false]]",
  summary: "update details of an existing playlist by explicit URI, share URL, or bare ID",
  run: async (args, world) => {
    const parsedArgs = parseUpdateArgs(args);
    if (!parsedArgs.ok) return parsedArgs;

    const validated = validateUpdatePlaylist(parsedArgs.value.input);
    if (!validated.ok) return err(formatPlaylistError(validated.error));

    const updated = await world.spotifyApi.updatePlaylist(validated.value);
    if (!updated.ok) return err(formatPlaylistError(updated.error));

    if (validated.value.name !== undefined) {
      const cache = createHarnessCacheSession(world);
      await cache.updatePlaylistNameIfCached(validated.value.id, validated.value.name);
      await cache.flush();
    }

    return ok(formatPlaylistUpdated(validated.value, parsedArgs.value.mode));
  },
};

async function expandBatchInputs(
  positionals: readonly string[],
  urisFile: string | undefined,
  world: World,
): Promise<Result<readonly string[], string>> {
  const out: string[] = [];
  let stdinConsumed = false;

  for (const token of positionals) {
    if (token === "-") {
      if (!stdinConsumed) {
        const stdinResult = await world.terminal.readStdin();
        if (!stdinResult.ok) return err(formatPlaylistError(stdinResult.error));
        out.push(...parseBatchLines(stdinResult.value));
        stdinConsumed = true;
      }
      continue;
    }
    out.push(token);
  }

  if (urisFile !== undefined) {
    const fileResult = await world.store.readTextFile(urisFile);
    if (!fileResult.ok) return err(formatPlaylistError(fileResult.error));
    out.push(...parseBatchLines(fileResult.value));
  }

  return ok(out);
}

async function resolveValidatedItems(
  inputs: readonly ValidatedPlaylistItemInput[],
  world: World,
): Promise<
  Result<{ readonly items: readonly ResolvedPlaylistItem[]; readonly searched: readonly ResolvedMatch[] }, string>
> {
  const items: ResolvedPlaylistItem[] = [];
  const searched: ResolvedMatch[] = [];

  for (const input of inputs) {
    switch (input.kind) {
      case "uri":
        items.push({ type: input.type, id: input.id, uri: input.uri });
        break;
      case "query": {
        const found = await world.spotifyApi.searchTopPlaylistItem(input.query, input.type);
        if (!found.ok) return err(formatPlaylistError(found.error));
        if (found.value === undefined) {
          return err(`[3/NOT_FOUND] No ${input.type} found matching "${input.query}"`);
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

  return ok({ items, searched });
}

async function enrichResolvedItems(
  items: readonly ResolvedPlaylistItem[],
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
      const looked = await world.spotifyApi.lookupPlaylistItemSummary(item.type, item.id);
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

async function fetchAllPlaylistItems(
  playlistId: string,
  world: World,
): Promise<Result<readonly PlaylistItem[], string>> {
  const all: PlaylistItem[] = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const fetched = await world.spotifyApi.listPlaylistItems(playlistId, { limit, offset });
    if (!fetched.ok) return err(formatPlaylistError(fetched.error));
    const parsed = parsePlaylistItems(fetched.value);
    if (!parsed.ok) return err(formatPlaylistError(parsed.error));
    all.push(...parsed.value.items);
    offset += limit;
    if (offset >= parsed.value.total || parsed.value.items.length === 0) break;
  }
  return ok(all);
}

type MutationParsedArgs = {
  readonly mode: OutputMode;
  readonly target?: string;
  readonly positionals: readonly string[];
  readonly urisFile?: string;
  readonly type?: string;
  readonly position?: string;
  readonly clear: boolean;
  readonly matches: readonly string[];
  readonly indices: readonly string[];
};

type AllowedMutationFlags = {
  readonly position?: boolean;
  readonly clear?: boolean;
  readonly matchIndex?: boolean;
};

function parseMutationArgs(args: readonly string[], allowed: AllowedMutationFlags): Result<MutationParsedArgs, string> {
  let mode: OutputMode = "json";
  let target: string | undefined;
  const positionals: string[] = [];
  let urisFile: string | undefined;
  let type: string | undefined;
  let position: string | undefined;
  let clear = false;
  const matches: string[] = [];
  const indices: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) continue;

    if (token === "--text" || token === "--text=true") {
      mode = "text";
      continue;
    }
    if (token === "--text=false") {
      mode = "json";
      continue;
    }
    if (token.startsWith("--text=")) {
      return err(`[1/INVALID_ARGUMENT] Invalid value for --text: ${token.slice("--text=".length)}`);
    }
    if (token === "--uris-file") {
      urisFile = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--uris-file=")) {
      urisFile = token.slice("--uris-file=".length);
      continue;
    }
    if (token === "--type") {
      type = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (token.startsWith("--type=")) {
      type = token.slice("--type=".length);
      continue;
    }
    if (allowed.position && token === "--position") {
      position = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (allowed.position && token.startsWith("--position=")) {
      position = token.slice("--position=".length);
      continue;
    }
    if (allowed.clear && token === "--clear") {
      clear = true;
      continue;
    }
    if (allowed.matchIndex && token === "--match") {
      matches.push(args[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (allowed.matchIndex && token.startsWith("--match=")) {
      matches.push(token.slice("--match=".length));
      continue;
    }
    if (allowed.matchIndex && token === "--index") {
      indices.push(args[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (allowed.matchIndex && token.startsWith("--index=")) {
      indices.push(token.slice("--index=".length));
      continue;
    }
    if (token !== "-" && token.startsWith("-")) {
      return err(`[1/INVALID_ARGUMENT] Unknown argument: ${token}`);
    }
    if (target === undefined) {
      target = token;
      continue;
    }
    positionals.push(token);
  }

  return ok({
    mode,
    ...(target !== undefined ? { target } : {}),
    positionals,
    ...(urisFile !== undefined ? { urisFile } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(position !== undefined ? { position } : {}),
    clear,
    matches,
    indices,
  });
}

const ADD_USAGE =
  "Usage: spotify playlist add <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--position <n>]";
const REPLACE_USAGE =
  "Usage: spotify playlist replace <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] | --clear";
const REMOVE_USAGE =
  "Usage: spotify playlist remove <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--match <text>] [--index <n>]";

/** Domain command running `add playlist items` (`POST /playlists/{id}/items`, 100-URI chunking). */
export const playlistAddCmd: Command = {
  kind: "domain",
  usage:
    "playlist-add <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--position <n>] [--text[=true|false]]",
  summary: "add tracks or episodes to a playlist with 100-URI chunking and enrichment",
  run: async (args, world) => {
    const parsedArgs = parseMutationArgs(args, { position: true });
    if (!parsedArgs.ok) return parsedArgs;

    const target = validatePlaylistTarget(parsedArgs.value.target, "write", ADD_USAGE);
    if (!target.ok) return err(formatPlaylistError(target.error));
    if (target.value.kind !== "id") return err(`[1/INVALID_ARGUMENT] ${ADD_USAGE}`);

    const itemType = validatePlaylistItemType(parsedArgs.value.type);
    if (!itemType.ok) return err(formatPlaylistError(itemType.error));

    const position = validateInsertPosition(parsedArgs.value.position);
    if (!position.ok) return err(formatPlaylistError(position.error));

    const rawItems = await expandBatchInputs(parsedArgs.value.positionals, parsedArgs.value.urisFile, world);
    if (!rawItems.ok) return rawItems;
    if (rawItems.value.length === 0) return err(`[1/INVALID_ARGUMENT] ${ADD_USAGE}`);

    const validatedItems = validatePlaylistItemInputs(rawItems.value, itemType.value);
    if (!validatedItems.ok) return err(formatPlaylistError(validatedItems.error));

    const resolved = await resolveValidatedItems(validatedItems.value, world);
    if (!resolved.ok) return resolved;

    const uris = resolved.value.items.map((item) => item.uri);
    const chunks = chunkPlaylistUris(uris);
    let snapshotId = "";
    let nextPos = position.value;
    for (const chunk of chunks) {
      const added = await world.spotifyApi.addPlaylistItems(target.value.id, chunk, nextPos);
      if (!added.ok) return err(formatPlaylistError(added.error));
      snapshotId = added.value.snapshot_id;
      if (nextPos !== undefined) nextPos += chunk.length;
    }

    const enriched = await enrichResolvedItems(resolved.value.items, world);
    return ok(
      formatPlaylistMutation(
        {
          status: "added",
          snapshot_id: snapshotId,
          uris,
          ...(enriched !== undefined ? { items: enriched } : {}),
          ...(resolved.value.searched.length > 0 ? { searched: resolved.value.searched } : {}),
        },
        parsedArgs.value.mode,
      ),
    );
  },
};

/** Domain command running `replace playlist items` (`PUT` + sequential `POST` 100-URI chunks, or `--clear`). */
export const playlistReplaceCmd: Command = {
  kind: "domain",
  usage:
    "playlist-replace <id|uri|url> ([<uri>...] [--uris-file <path>] [-] [--type track|episode] | --clear) [--text[=true|false]]",
  summary: "replace all playlist items with 100-URI chunking, or clear with --clear",
  run: async (args, world) => {
    const parsedArgs = parseMutationArgs(args, { clear: true });
    if (!parsedArgs.ok) return parsedArgs;

    const target = validatePlaylistTarget(parsedArgs.value.target, "write", REPLACE_USAGE);
    if (!target.ok) return err(formatPlaylistError(target.error));
    if (target.value.kind !== "id") return err(`[1/INVALID_ARGUMENT] ${REPLACE_USAGE}`);

    const hasInputSources = parsedArgs.value.positionals.length > 0 || parsedArgs.value.urisFile !== undefined;
    if (parsedArgs.value.clear && hasInputSources) {
      return err("[1/INVALID_ARGUMENT] Cannot combine --clear with item inputs");
    }

    if (parsedArgs.value.clear) {
      const cleared = await world.spotifyApi.replacePlaylistItems(target.value.id, []);
      if (!cleared.ok) return err(formatPlaylistError(cleared.error));
      return ok(
        formatPlaylistMutation({ status: "cleared", snapshot_id: cleared.value.snapshot_id }, parsedArgs.value.mode),
      );
    }

    const itemType = validatePlaylistItemType(parsedArgs.value.type);
    if (!itemType.ok) return err(formatPlaylistError(itemType.error));

    const rawItems = await expandBatchInputs(parsedArgs.value.positionals, parsedArgs.value.urisFile, world);
    if (!rawItems.ok) return rawItems;
    if (rawItems.value.length === 0) return err(`[1/INVALID_ARGUMENT] ${REPLACE_USAGE}`);

    const validatedItems = validatePlaylistItemInputs(rawItems.value, itemType.value);
    if (!validatedItems.ok) return err(formatPlaylistError(validatedItems.error));

    const resolved = await resolveValidatedItems(validatedItems.value, world);
    if (!resolved.ok) return resolved;

    const uris = resolved.value.items.map((item) => item.uri);
    const chunks = chunkPlaylistUris(uris);
    let snapshotId = "";
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk === undefined) continue;
      const step =
        i === 0
          ? await world.spotifyApi.replacePlaylistItems(target.value.id, chunk)
          : await world.spotifyApi.addPlaylistItems(target.value.id, chunk);
      if (!step.ok) return err(formatPlaylistError(step.error));
      snapshotId = step.value.snapshot_id;
    }

    const enriched = await enrichResolvedItems(resolved.value.items, world);
    return ok(
      formatPlaylistMutation(
        {
          status: "replaced",
          snapshot_id: snapshotId,
          uris,
          ...(enriched !== undefined ? { items: enriched } : {}),
          ...(resolved.value.searched.length > 0 ? { searched: resolved.value.searched } : {}),
        },
        parsedArgs.value.mode,
      ),
    );
  },
};

/** Domain command running `remove playlist items` (`DELETE /playlists/{id}/items`, 100-URI chunking). */
export const playlistRemoveCmd: Command = {
  kind: "domain",
  usage:
    "playlist-remove <id|uri|url> [<uri>...] [--uris-file <path>] [-] [--type track|episode] [--match <text>] [--index <n[,m]>] [--text[=true|false]]",
  summary: "remove tracks or episodes from a playlist by URI, search, --match, or raw 1-based --index",
  run: async (args, world) => {
    const parsedArgs = parseMutationArgs(args, { matchIndex: true });
    if (!parsedArgs.ok) return parsedArgs;

    for (const m of parsedArgs.value.matches) {
      if (m.trim() === "") {
        return err("[1/INVALID_ARGUMENT] --match cannot be empty");
      }
    }

    const target = validatePlaylistTarget(parsedArgs.value.target, "write", REMOVE_USAGE);
    if (!target.ok) return err(formatPlaylistError(target.error));
    if (target.value.kind !== "id") return err(`[1/INVALID_ARGUMENT] ${REMOVE_USAGE}`);

    const itemType = validatePlaylistItemType(parsedArgs.value.type);
    if (!itemType.ok) return err(formatPlaylistError(itemType.error));

    const parsedIndices = parseRemoveIndices(parsedArgs.value.indices);
    if (!parsedIndices.ok) return err(formatPlaylistError(parsedIndices.error));

    const rawItems = await expandBatchInputs(parsedArgs.value.positionals, parsedArgs.value.urisFile, world);
    if (!rawItems.ok) return rawItems;

    if (rawItems.value.length === 0 && parsedArgs.value.matches.length === 0 && parsedIndices.value.length === 0) {
      return err(`[1/INVALID_ARGUMENT] ${REMOVE_USAGE}`);
    }

    const collected: ResolvedPlaylistItem[] = [];
    const searched: ResolvedMatch[] = [];

    if (rawItems.value.length > 0) {
      const validatedItems = validatePlaylistItemInputs(rawItems.value, itemType.value);
      if (!validatedItems.ok) return err(formatPlaylistError(validatedItems.error));
      const resolved = await resolveValidatedItems(validatedItems.value, world);
      if (!resolved.ok) return resolved;
      collected.push(...resolved.value.items);
      searched.push(...resolved.value.searched);
    }

    if (parsedArgs.value.matches.length > 0 || parsedIndices.value.length > 0) {
      const allItems = await fetchAllPlaylistItems(target.value.id, world);
      if (!allItems.ok) return allItems;
      const selected = selectItemsToRemove(allItems.value, parsedArgs.value.matches, parsedIndices.value);
      if (!selected.ok) return err(formatPlaylistError(selected.error));
      collected.push(...selected.value);
    }

    const deduped = dedupeResolvedPlaylistItems(collected);
    const uris = deduped.map((item) => item.uri);
    const chunks = chunkPlaylistUris(uris);
    let snapshotId = "";
    for (const chunk of chunks) {
      const removed = await world.spotifyApi.removePlaylistItems(target.value.id, chunk);
      if (!removed.ok) return err(formatPlaylistError(removed.error));
      snapshotId = removed.value.snapshot_id;
    }

    const enriched = await enrichResolvedItems(deduped, world);
    return ok(
      formatPlaylistMutation(
        {
          status: "removed",
          snapshot_id: snapshotId,
          uris,
          ...(enriched !== undefined ? { items: enriched } : {}),
          ...(searched.length > 0 ? { searched } : {}),
        },
        parsedArgs.value.mode,
      ),
    );
  },
};
