import type { AuthSession, ClientConfig, StoredSessionRead } from "../../auth/nouns.ts";
import type {
  DeleteSession,
  ReadClientConfig,
  ReadEnvClientId,
  ReadSession,
  WriteClientConfig,
  WriteSession,
} from "../../auth/ports.ts";
import {
  CACHE_SCHEMA_VERSION,
  type CacheEntry,
  type MetadataCacheData,
  type StoredCacheRead,
} from "../../cache/nouns.ts";
import type { DeleteMetadataCache, ReadMetadataCache, WriteMetadataCache } from "../../cache/ports.ts";
import { cacheKey } from "../../cache/queries.ts";
import { parseStoredCache } from "../../cache/verbs.ts";
import type { ReadBatchFile } from "../../playlists/ports.ts";
import { err, ok } from "../../shared/types.ts";

/** In-memory mock of `~/.spotify-cli/` files and `SPOTIFY_CLIENT_ID` environment variable. */
export type LocalStoreMock = {
  /** Read the current stored Auth Session state. */
  readonly readSession: ReadSession;
  /** Persist an Auth Session atomically with `0o600` permissions. */
  readonly writeSession: WriteSession;
  /** Delete the stored Auth Session while keeping Client Config. */
  readonly deleteSession: DeleteSession;
  /** Read the saved Client Config if present. */
  readonly readClientConfig: ReadClientConfig;
  /** Persist Client Config atomically with `0o600` permissions. */
  readonly writeClientConfig: WriteClientConfig;
  /** Read the simulated `SPOTIFY_CLIENT_ID` environment variable. */
  readonly readEnvClientId: ReadEnvClientId;
  /** Set or clear the simulated `SPOTIFY_CLIENT_ID` environment variable. */
  readonly setEnvClientId: (value: string | undefined) => void;
  /** Corrupt the stored `tokens.json` file to test `TOKEN_CORRUPTED` handling. */
  readonly corruptTokens: () => void;
  /** Inspect current store state and permissions for scenario assertions. */
  readonly inspect: () => string;
  /** Number of atomic writes performed on `tokens.json`. */
  readonly writeCount: () => number;
  /** Write an in-memory UTF-8 text file for `--uris-file` testing (never touches disk). */
  readonly writeTextFile: (path: string, content: string) => void;
  /** Remove an in-memory UTF-8 text file. */
  readonly removeTextFile: (path: string) => void;
  /** Read an in-memory UTF-8 text file for `--uris-file`, returning `INVALID_ARGUMENT` if missing. */
  readonly readTextFile: ReadBatchFile;
  /** Read and validate the in-memory `cache.json` file (CA-1..CA-4, D8, D48). */
  readonly readCache: ReadMetadataCache;
  /** Persist `cache.json` atomically with `0o600` permissions (CA-1, D8, I4). */
  readonly writeCache: WriteMetadataCache;
  /** Delete `cache.json` idempotently, failing only when simulated OS failure is queued (CA-4, D48). */
  readonly deleteCache: DeleteMetadataCache;
  /** Corrupt `cache.json` with invalid JSON for testing corruption recovery. */
  readonly corruptCache: () => void;
  /** Make the next `writeCache` call return `API_ERROR` to test best-effort flush swallowing. */
  readonly failNextCacheWrite: () => void;
  /** Make the next `deleteCache` call return `API_ERROR` to test OS delete failure surfacing. */
  readonly failNextCacheDelete: () => void;
  /** Seed `count` sequential artist Cache Entries starting at `startMs` for LRU eviction scenarios. */
  readonly seedCacheLru: (count: number, startMs: number) => void;
  /** Inspect current `cache.json` state, mode, entry count, and write count. */
  readonly inspectCache: () => string;
  /** Total cache reads performed on `cache.json` (used to verify `--no-cache` zero I/O). */
  readonly cacheReadCount: () => number;
  /** Total successful atomic writes performed on `cache.json`. */
  readonly cacheWriteCount: () => number;
};

type TokenSlot =
  | { readonly kind: "missing" }
  | { readonly kind: "corrupted"; readonly reason: string }
  | { readonly kind: "present"; readonly session: AuthSession; readonly mode: "0600" };

type ConfigSlot =
  | { readonly kind: "missing" }
  | { readonly kind: "present"; readonly config: ClientConfig; readonly mode: "0600" };

type CacheSlot =
  | { readonly kind: "missing" }
  | { readonly kind: "raw"; readonly content: string; readonly mode: "0600" };

/**
 * Create an isolated in-memory {@link LocalStoreMock} (never touches `~/.spotify-cli/`, I10).
 *
 * @returns Fresh {@link LocalStoreMock}.
 */
export function createLocalStoreMock(): LocalStoreMock {
  let tokenSlot: TokenSlot = { kind: "missing" };
  let configSlot: ConfigSlot = { kind: "missing" };
  let cacheSlot: CacheSlot = { kind: "missing" };
  let envClientId: string | undefined;
  let sessionWrites = 0;
  let cacheReads = 0;
  let cacheWrites = 0;
  let nextCacheWriteFails = false;
  let nextCacheDeleteFails = false;
  const textFiles = new Map<string, string>();

  const parseCurrentCache = (): StoredCacheRead => {
    if (cacheSlot.kind === "missing") return { kind: "missing" };
    return parseStoredCache(cacheSlot.content);
  };

  return {
    readSession: async (): Promise<StoredSessionRead> => {
      switch (tokenSlot.kind) {
        case "missing":
          return { kind: "missing" };
        case "corrupted":
          return { kind: "corrupted", reason: tokenSlot.reason };
        case "present":
          return { kind: "present", session: tokenSlot.session };
        default:
          return tokenSlot satisfies never;
      }
    },
    writeSession: async (session) => {
      sessionWrites += 1;
      tokenSlot = { kind: "present", session, mode: "0600" };
    },
    deleteSession: async () => {
      tokenSlot = { kind: "missing" };
    },
    readClientConfig: async () => (configSlot.kind === "present" ? configSlot.config : undefined),
    writeClientConfig: async (config) => {
      configSlot = { kind: "present", config, mode: "0600" };
    },
    readEnvClientId: () => envClientId,
    setEnvClientId: (value) => {
      envClientId = value;
    },
    corruptTokens: () => {
      tokenSlot = { kind: "corrupted", reason: "invalid JSON" };
    },
    inspect: () => {
      const tokensPart =
        tokenSlot.kind === "present"
          ? `tokens=present mode=${tokenSlot.mode}`
          : tokenSlot.kind === "corrupted"
            ? "tokens=corrupted mode=0600"
            : "tokens=missing mode=none";
      const configPart =
        configSlot.kind === "present"
          ? `config=${configSlot.config.clientId} mode=${configSlot.mode}`
          : "config=missing mode=none";
      return `${tokensPart} ${configPart}`;
    },
    writeCount: () => sessionWrites,
    writeTextFile: (path, content) => {
      textFiles.set(path, content);
    },
    removeTextFile: (path) => {
      textFiles.delete(path);
    },
    readTextFile: async (path) => {
      const content = textFiles.get(path);
      if (content === undefined) {
        return err({ exitCode: 1, code: "INVALID_ARGUMENT", message: `Cannot read --uris-file: ${path}` });
      }
      return ok(content);
    },
    readCache: async () => {
      cacheReads += 1;
      return parseCurrentCache();
    },
    writeCache: async (data) => {
      if (nextCacheWriteFails) {
        nextCacheWriteFails = false;
        return err({ exitCode: 3, code: "API_ERROR", message: "Failed to write metadata cache" });
      }
      cacheWrites += 1;
      cacheSlot = { kind: "raw", content: JSON.stringify(data), mode: "0600" };
      return ok(undefined);
    },
    deleteCache: async () => {
      if (nextCacheDeleteFails) {
        nextCacheDeleteFails = false;
        if (cacheSlot.kind !== "missing") {
          return err({ exitCode: 3, code: "API_ERROR", message: "Failed to delete metadata cache" });
        }
      }
      cacheSlot = { kind: "missing" };
      return ok(undefined);
    },
    corruptCache: () => {
      cacheSlot = { kind: "raw", content: "{not valid json", mode: "0600" };
    },
    failNextCacheWrite: () => {
      nextCacheWriteFails = true;
    },
    failNextCacheDelete: () => {
      nextCacheDeleteFails = true;
    },
    seedCacheLru: (count, startMs) => {
      const entries: Record<string, CacheEntry> = {};
      for (let i = 0; i < count; i += 1) {
        const id = `lru_${String(i).padStart(3, "0")}`;
        const timestamp = startMs + i;
        entries[cacheKey("artist", id)] = {
          summary: { type: "artist", id, name: `Artist ${i}` },
          cachedAt: timestamp,
          accessedAt: timestamp,
        };
      }
      const data: MetadataCacheData = { version: CACHE_SCHEMA_VERSION, entries };
      cacheSlot = { kind: "raw", content: JSON.stringify(data), mode: "0600" };
    },
    inspectCache: () => {
      if (cacheSlot.kind === "missing") {
        return `cache=missing mode=none entries=0 writes=${cacheWrites}`;
      }
      const parsed = parseStoredCache(cacheSlot.content);
      if (parsed.kind === "corrupted") {
        return `cache=corrupted mode=${cacheSlot.mode} entries=0 writes=${cacheWrites}`;
      }
      const count = parsed.kind === "present" ? Object.keys(parsed.data.entries).length : 0;
      return `cache=present mode=${cacheSlot.mode} entries=${count} writes=${cacheWrites}`;
    },
    cacheReadCount: () => cacheReads,
    cacheWriteCount: () => cacheWrites,
  };
}
