import { chmod, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Return the default `~/.spotify-cli` configuration directory path.
 *
 * @returns Absolute path to the default Spotify CLI directory.
 */
export function defaultConfigDir(): string {
  return join(homedir(), ".spotify-cli");
}

/**
 * Check whether an unknown filesystem error represents `ENOENT` (missing file or directory).
 *
 * @param error - Unknown error caught from `node:fs/promises`.
 * @returns `true` when `error.code === "ENOENT"`.
 */
export function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

/**
 * Atomically persist a JSON payload to `filePath` with `0o600` permissions inside a `0o700` directory (D8, D15, I4, I6).
 *
 * Writes to a sibling temporary file first and renames it into place, cleaning up the temp file on any failure.
 *
 * @param dir - Parent directory ensured with `0o700` permissions.
 * @param filePath - Final destination path.
 * @param payload - JSON-serializable value to write.
 * @param tmpPrefix - Prefix for the sibling temporary filename (defaults to `".tmp"`).
 */
export async function atomicWriteJson(
  dir: string,
  filePath: string,
  payload: unknown,
  tmpPrefix = ".tmp",
): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const tmpPath = join(dir, `${tmpPrefix}.${process.pid}.${crypto.randomUUID()}`);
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
