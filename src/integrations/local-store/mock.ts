import type { AuthSession, ClientConfig, StoredSessionRead } from "../../auth/nouns.ts";
import type {
  DeleteSession,
  ReadClientConfig,
  ReadEnvClientId,
  ReadSession,
  WriteClientConfig,
  WriteSession,
} from "../../auth/ports.ts";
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
};

type TokenSlot =
  | { readonly kind: "missing" }
  | { readonly kind: "corrupted"; readonly reason: string }
  | { readonly kind: "present"; readonly session: AuthSession; readonly mode: "0600" };

type ConfigSlot =
  | { readonly kind: "missing" }
  | { readonly kind: "present"; readonly config: ClientConfig; readonly mode: "0600" };

/**
 * Create an isolated in-memory {@link LocalStoreMock} (never touches `~/.spotify-cli/`, I10).
 *
 * @returns Fresh {@link LocalStoreMock}.
 */
export function createLocalStoreMock(): LocalStoreMock {
  let tokenSlot: TokenSlot = { kind: "missing" };
  let configSlot: ConfigSlot = { kind: "missing" };
  let envClientId: string | undefined;
  let sessionWrites = 0;
  const textFiles = new Map<string, string>();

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
  };
}
