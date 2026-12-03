import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { type AuthSession, type ClientConfig, ClientId, type StoredSessionRead } from "../../auth/nouns.ts";
import type {
  DeleteSession,
  ReadClientConfig,
  ReadEnvClientId,
  ReadSession,
  WriteClientConfig,
  WriteSession,
} from "../../auth/ports.ts";

const StoredTokensDiskSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number().finite(),
  scope: z.union([z.string(), z.array(z.string())]),
});

const ClientConfigDiskSchema = z.object({
  client_id: z.string().trim().min(1),
});

/** Options for constructing the real filesystem-backed local store adapter. */
export type RealLocalStoreOptions = {
  /** Override config directory (defaults to `~/.spotify-cli`; inject temp dir in tests per I10). */
  readonly configDir?: string;
  /** Override environment reader (defaults to `process.env.SPOTIFY_CLIENT_ID`). */
  readonly readEnv?: ReadEnvClientId;
};

/** Real filesystem-backed local store implementing all auth persistence ports (D11, D15, I6). */
export type RealLocalStore = {
  /** Read and validate `tokens.json`. */
  readonly readSession: ReadSession;
  /** Atomically write `tokens.json` with `0o600` permissions inside a `0o700` directory. */
  readonly writeSession: WriteSession;
  /** Delete `tokens.json` idempotently while preserving `config.json`. */
  readonly deleteSession: DeleteSession;
  /** Read and validate `config.json`. */
  readonly readClientConfig: ReadClientConfig;
  /** Atomically write `config.json` with `0o600` permissions inside a `0o700` directory. */
  readonly writeClientConfig: WriteClientConfig;
  /** Read `SPOTIFY_CLIENT_ID` from the process environment. */
  readonly readEnvClientId: ReadEnvClientId;
};

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function atomicWriteJson(dir: string, filePath: string, payload: unknown): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const tmpPath = join(dir, `.tmp.${process.pid}.${crypto.randomUUID()}`);
  const serialized = JSON.stringify(payload, null, 2);
  try {
    await writeFile(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    await chmod(tmpPath, 0o600);
    await rename(tmpPath, filePath);
  } catch (error) {
    await unlink(tmpPath).catch(() => {});
    throw error;
  }
}

/**
 * Create a real filesystem-backed {@link RealLocalStore} with atomic `0o600` writes (D11, D15, I6).
 *
 * @param options - Optional directory and environment reader overrides.
 * @returns Configured {@link RealLocalStore}.
 */
export function createRealLocalStore(options: RealLocalStoreOptions = {}): RealLocalStore {
  const configDir = options.configDir ?? join(homedir(), ".spotify-cli");
  const tokensPath = join(configDir, "tokens.json");
  const configPath = join(configDir, "config.json");
  const readEnvClientId: ReadEnvClientId = options.readEnv ?? (() => process.env.SPOTIFY_CLIENT_ID);

  const readSession: ReadSession = async (): Promise<StoredSessionRead> => {
    let raw: string;
    try {
      raw = await readFile(tokensPath, "utf8");
    } catch (error) {
      if (isEnoent(error)) return { kind: "missing" };
      return { kind: "corrupted", reason: error instanceof Error ? error.message : String(error) };
    }

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return { kind: "corrupted", reason: "invalid JSON" };
    }

    const parsed = StoredTokensDiskSchema.safeParse(json);
    if (!parsed.success) {
      return { kind: "corrupted", reason: "invalid token schema" };
    }

    const scope =
      typeof parsed.data.scope === "string"
        ? parsed.data.scope.split(/\s+/).filter((s) => s.length > 0)
        : parsed.data.scope.filter((s) => s.length > 0);

    const session: AuthSession = {
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token,
      expiresAt: parsed.data.expires_at,
      scope,
    };

    return { kind: "present", session };
  };

  const writeSession: WriteSession = async (session) => {
    await atomicWriteJson(configDir, tokensPath, {
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
      expires_at: session.expiresAt,
      scope: [...session.scope],
    });
  };

  const deleteSession: DeleteSession = async () => {
    try {
      await unlink(tokensPath);
    } catch (error) {
      if (!isEnoent(error)) throw error;
    }
  };

  const readClientConfig: ReadClientConfig = async (): Promise<ClientConfig | undefined> => {
    let raw: string;
    try {
      raw = await readFile(configPath, "utf8");
    } catch {
      return undefined;
    }

    try {
      const parsed = ClientConfigDiskSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) return undefined;
      return { clientId: ClientId(parsed.data.client_id) };
    } catch {
      return undefined;
    }
  };

  const writeClientConfig: WriteClientConfig = async (config) => {
    let existing: Record<string, unknown> = {};
    try {
      const raw = await readFile(configPath, "utf8");
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        existing = { ...parsed };
      }
    } catch {
      // Missing or corrupted config.json — start fresh on save.
    }
    await atomicWriteJson(configDir, configPath, { ...existing, client_id: config.clientId });
  };

  return {
    readSession,
    writeSession,
    deleteSession,
    readClientConfig,
    writeClientConfig,
    readEnvClientId,
  };
}
