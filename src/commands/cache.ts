/**
 * CLI command handlers for Metadata Cache inspection and cleanup (`cache status`, `cache clear`).
 *
 * Delegates all domain rules to `src/cache/` queries and verbs and wires the real filesystem cache adapter
 * at the edge (CA-3, CA-4, D1, D6, D8, D47-D49, I1, I4, I7).
 *
 * @module
 */

import type { DeleteMetadataCache, Now, ReadMetadataCache } from "../cache/ports.ts";
import { cacheStatus } from "../cache/queries.ts";
import { clearMetadataCache } from "../cache/verbs.ts";
import { apiError, argsError, ErrorCode } from "../errors.js";
import { createRealCacheStore } from "../integrations/local-store/real-cache.ts";
import { output as defaultOutput } from "../output.js";
import type { CommandHandler, ParsedArgs } from "./index.js";

/** Injectable runtime dependencies for {@link createCacheCommands}. */
export interface CacheCommandDeps {
  /** Read and validate `~/.spotify-cli/cache.json`. */
  readonly readCache: ReadMetadataCache;
  /** Delete `~/.spotify-cli/cache.json` idempotently. */
  readonly deleteCache: DeleteMetadataCache;
  /** Clock port returning current Unix ms. */
  readonly now: Now;
  /** Display path reported by `spotify cache status`. */
  readonly displayPath: string;
  /** Structured CLI output sink (defaults to {@link defaultOutput}). */
  readonly writeOutput: (data: unknown) => void;
}

/** Set of Metadata Cache CLI command handlers produced by {@link createCacheCommands}. */
export interface CacheCommands {
  /** Handles `spotify cache status`. */
  readonly cacheStatusCommand: CommandHandler;
  /** Handles `spotify cache clear`. */
  readonly cacheClearCommand: CommandHandler;
}

function rejectUnsupportedCacheArgs(args: ParsedArgs): void {
  const unknownFlag = Object.keys(args.flags)[0];
  if (unknownFlag !== undefined) {
    throw argsError(`Unknown argument: --${unknownFlag}`, ErrorCode.INVALID_ARGUMENT);
  }
  const extraPositional = args.positional[0];
  if (extraPositional !== undefined) {
    throw argsError(`Unexpected argument: ${extraPositional}`, ErrorCode.INVALID_ARGUMENT);
  }
}

/**
 * Create Metadata Cache CLI command handlers with optional dependency overrides for testing (I10).
 *
 * @param overrides - Partial dependency overrides.
 * @returns Configured {@link CacheCommands}.
 */
export function createCacheCommands(overrides?: Partial<CacheCommandDeps>): CacheCommands {
  let cachedDefaultStore: ReturnType<typeof createRealCacheStore> | undefined;
  const getDefaultStore = () => {
    if (cachedDefaultStore === undefined) {
      cachedDefaultStore = createRealCacheStore();
    }
    return cachedDefaultStore;
  };

  const deps: CacheCommandDeps = {
    readCache: overrides?.readCache ?? (() => getDefaultStore().readCache()),
    deleteCache: overrides?.deleteCache ?? (() => getDefaultStore().deleteCache()),
    now: overrides?.now ?? (() => Date.now()),
    displayPath: overrides?.displayPath ?? "~/.spotify-cli/cache.json",
    writeOutput: overrides?.writeOutput ?? defaultOutput,
  };

  const cacheStatusCommand: CommandHandler = async (args) => {
    rejectUnsupportedCacheArgs(args);
    const stored = await deps.readCache();
    const status = cacheStatus(stored, deps.now(), deps.displayPath);
    deps.writeOutput(status);
  };

  const cacheClearCommand: CommandHandler = async (args) => {
    rejectUnsupportedCacheArgs(args);
    const stored = await deps.readCache();
    const deleted = await deps.deleteCache();
    if (!deleted.ok) {
      throw apiError(deleted.error.message, { code: ErrorCode.API_ERROR });
    }
    const result = clearMetadataCache(stored);
    deps.writeOutput(result);
  };

  return {
    cacheStatusCommand,
    cacheClearCommand,
  };
}

const defaultHandlers = createCacheCommands();

/** Handle `spotify cache status` — inspect Metadata Cache status, counts, TTL, and path (CA-3, D47, D49). */
export const cacheStatusCommand: CommandHandler = defaultHandlers.cacheStatusCommand;

/** Handle `spotify cache clear` — clear the local Metadata Cache idempotently (CA-4, D8, D48). */
export const cacheClearCommand: CommandHandler = defaultHandlers.cacheClearCommand;
