import type { OpenBrowser } from "../../auth/ports.ts";
import { err, ok, type Result } from "../../shared/types.ts";

/**
 * Build the OS-specific command vector to launch a URL in the default browser (D11).
 *
 * Uses `cmd /c start "" <url>` on Windows because `start` is a `cmd.exe` built-in.
 *
 * @param url - URL to open.
 * @param platform - Target OS platform (defaults to `process.platform`).
 * @returns Command and arguments suitable for `Bun.spawn`.
 */
export function buildBrowserCommand(url: string, platform: NodeJS.Platform = process.platform): readonly string[] {
  if (platform === "darwin") return ["open", url];
  if (platform === "win32") return ["cmd", "/c", "start", "", url];
  return ["xdg-open", url];
}

/**
 * Create the real OS browser opener implementing {@link OpenBrowser} (D11, D18).
 *
 * Never throws on launch failure (e.g. headless Linux missing `xdg-open`), returning `err(...)` so the caller can keep
 * the local callback server alive while the user opens the printed URL manually.
 *
 * @param platform - Optional platform override.
 * @returns An {@link OpenBrowser} port implementation.
 */
export function createRealBrowserOpener(platform: NodeJS.Platform = process.platform): OpenBrowser {
  return async (url): Promise<Result<void, string>> => {
    try {
      const cmd = buildBrowserCommand(url, platform);
      const proc = Bun.spawn([...cmd], { stdout: "ignore", stderr: "ignore" });
      const code = await proc.exited;
      return code === 0 ? ok(undefined) : err(`Browser opener exited with code ${code}`);
    } catch (error) {
      return err(error instanceof Error ? error.message : String(error));
    }
  };
}
