import {
  formatPlaylist,
  formatPlaylistCreated,
  formatPlaylistError,
  formatPlaylistItems,
  formatPlaylistList,
  formatPlaylistUpdated,
} from "../../src/playlists/format.ts";
import type { CreatePlaylistInput, PlaylistPaginationInput, UpdatePlaylistInput } from "../../src/playlists/nouns.ts";
import {
  parsePlaylist,
  parsePlaylistItems,
  parsePlaylistList,
  validateCreatePlaylist,
  validatePlaylistPagination,
  validatePlaylistTarget,
  validateUpdatePlaylist,
} from "../../src/playlists/verbs.ts";
import type { ResolvedMatch } from "../../src/shared/entity.ts";
import { err, type OutputMode, ok, type Result } from "../../src/shared/types.ts";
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

    return ok(formatPlaylistUpdated(validated.value, parsedArgs.value.mode));
  },
};
